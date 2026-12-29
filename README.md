# BriefReady

**Turn Unclear Requests into Clear Project Briefs.**

BriefReady is a project requirement analysis web application built for freelancers and small development teams. Users paste raw client messages, and BriefReady returns a structured six-part brief containing:

1. **Original Client Request** (preserved verbatim)
2. **Confirmed Requirements** (only concrete details clearly stated by the client)
3. **Unclear Requirements** (vague, tentative, or subjective phrasing needing explanation)
4. **Missing Information** (important details absent from the request)
5. **Deliverables Checklist** (interactive checklist synced with the final brief)
6. **Questions for the Client** (specific questions tied directly to unclear & missing details)

> BriefReady is a **requirement analysis tool**, not a website builder.

## Tech Stack

- **Frontend:** HTML, CSS, Vanilla JavaScript (responsive SaaS UI)
- **Backend:** Python, Flask (`POST /generate-brief`)
- **Analysis Engine:** Optional server-side AI (`GEMINI_API_KEY` or `OPENAI_API_KEY`) with a dynamic rule-based fallback built in
- **Version Control:** Git / GitHub

## Project Structure

```
briefready/
├── app.py                   # Flask server & POST /generate-brief API
├── analyzer.py              # Hybrid AI + rule-based requirement analyzer
├── requirements.txt         # Python dependencies
├── .env.example             # Optional backend AI configuration
├── .gitignore
├── templates/
│   └── index.html           # Main BriefReady page
└── static/
    ├── css/
    │   └── styles.css       # White, navy blue & teal responsive styles
    └── js/
        └── app.js           # Client interactions, checklist, Edit/Copy/Regenerate
```

## Getting Started

1. Create and activate a virtual environment:
   ```powershell
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   ```
2. Install dependencies:
   ```powershell
   pip install -r requirements.txt
   ```
3. *(Optional)* Configure an AI provider strictly on the backend:
   ```powershell
   Copy-Item .env.example .env
   # Add GEMINI_API_KEY or OPENAI_API_KEY inside .env
   ```
   If no API key is configured, BriefReady automatically runs its built-in rule-based analyzer.
4. Start the Flask server:
   ```powershell
   python app.py
   ```
5. Open `http://127.0.0.1:5000` in your browser.

## API Reference

### `POST /generate-brief`

**Request Body:**
```json
{
  "request": "We need a modern bakery website with 5 pages and a contact form. Maybe online ordering later."
}
```

**Response (`200 OK`):**
Returns JSON containing `success`, `is_relevant`, `analysis_mode`, `project_type`, `summary`, `original_request`, `confirmed_requirements`, `unclear_requirements`, `missing_information`, `deliverables`, `client_questions`, and `meta`.

## Running Tests

```powershell
python -m unittest test_app.py -v
```
## Live Demo

**Live Application:** https://briefready-gioi.onrender.com

**Health Check:** https://briefready-gioi.onrender.com/health

BriefReady is deployed publicly using Render. Users can access the application through their browser without running the backend locally.

## Deployment

The application is deployed on Render.

- **Platform:** Render
- **Runtime:** Python 3
- **Web Server:** Gunicorn
- **Build Command:** `pip install -r requirements.txt`
- **Start Command:** `gunicorn app:app`
- **Public URL:** https://briefready-gioi.onrender.com

## Testing and Validation

The deployed application has been tested with:

1. A detailed e-commerce website request.
2. A short portfolio website request.
3. A vague business website request.
4. An irrelevant non-project request.

The tests verified project classification, requirement extraction, ambiguity detection, missing information identification, deliverable generation, and irrelevant input rejection.