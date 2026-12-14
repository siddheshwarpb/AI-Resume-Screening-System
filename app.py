import io
import logging

from google.genai import errors, types
import pdf2image
import streamlit as st

from src.config import get_settings
from src.utils.llm_client import LLMClient
from src.utils.logging_config import setup_logging

logger = logging.getLogger(__name__)

st.set_page_config(page_title="ATS Resume Expert")

# Configure logging first so startup/config issues are captured in JSON logs.
setup_logging("INFO")

try:
    settings = get_settings()
except Exception as exc:
    logger.error("configuration_error", extra={"error_type": type(exc).__name__})
    st.error(
        "Configuration error: please check your `.env` file and required settings "
        "(such as `GOOGLE_API_KEY` and scoring weights summing to `1.0`)."
    )
    st.stop()

# Reconfigure root logger to match validated LOG_LEVEL.
setup_logging(settings.log_level)

if "llm_client" not in st.session_state:
    st.session_state.llm_client = LLMClient(settings)

llm_client: LLMClient = st.session_state.llm_client


def get_gemini_response(
    client: LLMClient,
    system_instruction: str,
    pdf_parts: list[types.Part],
    job_description: str,
) -> str:
    contents = [
        *pdf_parts,
        f"Job Description:\n{job_description}",
    ]
    response = client.generate(
        contents,
        system_instruction=system_instruction,
        temperature=0.0,
    )
    return response.text or ""


def input_pdf_setup(uploaded_file) -> list[types.Part]:
    if uploaded_file is None:
        raise ValueError("No resume PDF was uploaded.")

    raw_bytes = uploaded_file.getvalue()
    if not raw_bytes:
        raise ValueError("Uploaded PDF file is empty.")

    images = pdf2image.convert_from_bytes(raw_bytes)
    if not images:
        raise ValueError("Could not render any pages from the uploaded PDF.")

    pdf_parts: list[types.Part] = []
    for page_img in images:
        img_byte_arr = io.BytesIO()
        page_img.save(img_byte_arr, format="JPEG")
        pdf_parts.append(
            types.Part.from_bytes(
                data=img_byte_arr.getvalue(),
                mime_type="image/jpeg",
            )
        )

    return pdf_parts


st.header("ATS Tracking System")

input_text = st.text_area("Job Description:", key="input")
uploaded_file = st.file_uploader("Upload your resume (PDF)...", type=["pdf"])

if uploaded_file is not None:
    st.success("PDF Uploaded Successfully")

submit1 = st.button("Tell Me About the Resume")
submit3 = st.button("Percentage Match")

input_prompt1 = """
You are an experienced HR professional with tech recruiting experience in Data Science,
Full Stack Web Development, Big Data Engineering, DevOps, and Data Analytics.
Review the provided resume against the job description.
Share a clear evaluation of role alignment, and highlight strengths and gaps/weaknesses
relative to the job requirements.
"""

input_prompt3 = """
You are a skilled ATS evaluator familiar with Data Science, Full Stack Web Development,
Big Data Engineering, DevOps, and Data Analytics hiring criteria.
Evaluate the resume against the job description in this exact order:
1. Match Percentage
2. Missing Keywords / Skills
3. Final Thoughts
"""


def _run_evaluation(prompt: str, heading: str, spinner_text: str) -> None:
    job_desc = (input_text or "").strip()
    if not job_desc:
        st.warning("Please enter a Job Description before running the evaluation.")
        return

    if uploaded_file is None:
        st.warning("Please upload a resume PDF first.")
        return

    try:
        with st.spinner(spinner_text):
            pdf_content = input_pdf_setup(uploaded_file)
            result_text = get_gemini_response(llm_client, prompt, pdf_content, job_desc)
    except ValueError as exc:
        logger.warning("resume_processing_failed", extra={"reason": str(exc)})
        st.error(f"Could not process the uploaded PDF: {exc}")
        return
    except OSError as exc:
        logger.error("pdf_renderer_os_error", extra={"error_type": type(exc).__name__})
        st.error(
            "Unable to render the PDF (check that Poppler is installed on your system)."
        )
        return
    except errors.APIError as exc:
        logger.error(
            "gemini_api_error",
            extra={"status_code": exc.code, "error_type": type(exc).__name__},
        )
        st.error(f"Gemini API error ({exc.code}): please try again in a moment.")
        return
    except Exception as exc:
        logger.exception("unexpected_evaluation_error", extra={"error_type": type(exc).__name__})
        st.error("Something went wrong while analyzing the resume. Please try again.")
        return

    st.subheader(heading)
    st.markdown(result_text)


if submit1:
    _run_evaluation(input_prompt1, "Evaluation", "Analyzing resume...")
elif submit3:
    _run_evaluation(input_prompt3, "ATS Match Result", "Calculating ATS match...")