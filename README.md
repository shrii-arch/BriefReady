# BriefReady 🚀
### From Unclear Requests to Clear Project Briefs

**BriefReady** is a web-based project requirement analysis tool that transforms unstructured client messages into clear, organised, and actionable project briefs.

It helps freelancers and development teams understand client requirements, identify missing information, detect unclear statements, and prepare better project plans before starting development.

---

## 🌐 Live Demo

**Website:** https://briefready-gioi.onrender.com

**GitHub Repository:** https://github.com/shrii-arch/BriefReady

---

## 🎯 Problem Statement

Client requirements are often shared through informal messages containing vague descriptions, incomplete details, and unclear expectations.

This can lead to:
- Miscommunication between clients and developers.
- Missing or misunderstood project requirements.
- Unnecessary revisions and delays.
- Difficulty identifying the actual project scope.

## 💡 Our Solution

BriefReady analyses raw client messages and converts them into a structured project brief, helping users understand what the client wants and what needs further clarification.

It is a **requirement analysis tool, not a website builder.**

---

## ✨ Key Features

1. **Original Client Request** – Preserves the original message for reference.
2. **Confirmed Requirements** – Identifies clearly stated project requirements.
3. **Unclear Requirements** – Highlights vague or ambiguous statements.
4. **Missing Information** – Identifies important details not provided by the client.
5. **Deliverables Checklist** – Provides an organised checklist of project deliverables.
6. **Client Clarification Questions** – Generates relevant questions to clarify incomplete requirements.
7. **Independent Editing** – Allows users to edit each of the six generated brief sections individually.
8. **Edit Indicators** – Identifies sections that have been modified.
9. **Reset Options** – Allows users to reset individual sections or all edits.
10. **Copy Updated Brief** – Copies the complete brief, including user modifications.

---

## ⚙️ Technology Stack

| Component | Technology |
|---|---|
| Frontend | HTML, CSS, JavaScript |
| Backend | Python |
| Backend Framework | Flask |
| Analysis Engine | Rule-based analysis with optional AI API integration |
| API | REST API |
| Version Control | Git and GitHub |
| Deployment | Render |

**Backend API Endpoint:** `POST /generate-brief`

The application supports rule-based analysis as a fallback when an external AI API is not configured.

---

## 🔄 How It Works

1. User enters an unstructured client request.
2. The request is sent to the Flask backend.
3. The analysis engine processes the input.
4. BriefReady generates a structured project brief.
5. Users review and edit the generated sections.
6. Users copy the complete updated brief.

---

## 📂 Project Structure

```text
BriefReady/
│
├── app.py
├── analyzer.py
├── test_app.py
├── requirements.txt
├── .env.example
├── .gitignore
│
├── templates/
│   └── index.html
│
└── static/
    ├── css/
    │   └── styles.css
    │
    └── js/
        └── app.js
```

---

## 🛠️ Installation and Setup

### 1. Clone the repository

```bash
git clone https://github.com/shrii-arch/BriefReady.git
```

### 2. Navigate to the project folder

```bash
cd BriefReady
```

### 3. Create a virtual environment

```bash
python -m venv .venv
```

### 4. Activate the virtual environment

For Windows PowerShell:

```powershell
.\.venv\Scripts\Activate.ps1
```

### 5. Install dependencies

```bash
pip install -r requirements.txt
```

### 6. Start the application

```bash
python app.py
```

### 7. Open in your browser

```text
http://127.0.0.1:5000
```

---

## 🔌 API Reference

### POST `/generate-brief`

**Request Example:**

```json
{
  "request": "We need a modern bakery website with 5 pages and a contact form. Maybe online ordering later."
}
```

**Response:**

The API returns structured JSON containing:

- Original request
- Confirmed requirements
- Unclear requirements
- Missing information
- Deliverables checklist
- Client clarification questions
- Analysis metadata

---

## 🚀 Future Development – Round 3

The following improvements are planned:

1. **PDF Export** – Allow users to download generated and edited briefs as PDF files.
2. **Brief History** – Enable users to save and revisit previously generated briefs.
3. **Input Validation** – Detect incomplete or invalid inputs before generating a project brief.

---

## 👥 Team ERROR406

**Hackathon:** CodePulseHackathon 2026

**Project:** BriefReady

**Team Members:**
- Shrija Das
- Sompreeti Ghosh
- Piya Saha
- Anshuparni Dey

**Institution:** Narula Institute of Technology

---

## 📌 Project Status

The Round 2 prototype has been developed and deployed. Core brief generation, requirement analysis, independent editing, reset functionality, and copying of updated briefs are implemented.

Further enhancements are planned for Round 3.

---

**BriefReady – Making Client Requirements Clearer, One Brief at a Time.**
