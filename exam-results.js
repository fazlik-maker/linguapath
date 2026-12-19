const params = new URLSearchParams(location.search);

const sessionId = params.get("session");

const get = id => document.getElementById(id);

let analysisParts = [];

let activeFilter = "all";


// API helper

async function api(url) {

    const response = await fetch(url, {
        cache: "no-store"
    });

    const data = await response.json();

    if (!response.ok || !data.success) {
        throw new Error(
            data.message || "Unable to load data"
        );
    }

    return data;
}


// Safe element creation

function createElement(tag, className, text) {

    const element = document.createElement(tag);

    if (className) {
        element.className = className;
    }

    if (text !== undefined) {
        element.textContent = text;
    }

    return element;
}


// Format exam duration

function formatTime(seconds) {

    seconds = Math.max(
        0,
        Math.floor(Number(seconds) || 0)
    );

    const minutes = Math.floor(seconds / 60);

    const remaining = seconds % 60;

    return (
        String(minutes).padStart(2, "0") +
        ":" +
        String(remaining).padStart(2, "0")
    );
}


// Load exam result

async function loadResults() {

    const uuidPattern =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (!sessionId || !uuidPattern.test(sessionId)) {

        get("pageStatus").textContent =
            "Invalid exam session.";

        return;
    }

    try {

        const data = await api(
            `/api/exam-sessions/${sessionId}/results`
        );

        if (!data.result) {
            throw new Error(
                "Your result is not ready yet."
            );
        }

        renderResults(data.result);

        get("pageStatus").hidden = true;

        get("resultsContent").hidden = false;

        await loadAnalysis();

    } catch (error) {

        get("pageStatus").textContent =
            error.message;

        console.error(error);
    }
}


// Render summary

function renderResults(result) {

    const score = Math.max(
        0,
        Math.min(
            100,
            Number(result.score_percentage) || 0
        )
    );

    get("examTitle").textContent =
        result.section_title;

    get("examType").textContent =
        result.exam_type === "academic"
            ? "IELTS Academic"
            : "IELTS General Training";

    get("scoreValue").textContent =
        `${score}%`;

    get("scoreCircle").style.setProperty(
        "--score-angle",
        `${score * 3.6}deg`
    );

    get("scoreFraction").textContent =
        `${result.correct_answers} / ` +
        `${result.total_questions} correct`;

    get("correctCount").textContent =
        result.correct_answers;

    get("incorrectCount").textContent =
        result.incorrect_answers;

    get("skippedCount").textContent =
        result.unanswered_questions;

    get("timeSpent").textContent =
        formatTime(result.time_spent_seconds);

    get("answeredCount").textContent =
        `${result.answered_questions} / ` +
        `${result.total_questions}`;

    if (result.section === "reading") {

        get("retryTest").href =
            `exam.html?mock=${encodeURIComponent(result.mock_number)}` +
            `&section=${encodeURIComponent(result.section)}`;

    } else {

        get("retryTest").hidden = true;
    }
}


// Load detailed analysis

async function loadAnalysis() {

    get("analysisStatus").textContent =
        "Loading answer analysis...";

    try {

        const data = await api(
            `/api/exam-sessions/${sessionId}/analysis`
        );

        analysisParts = data.parts;

        renderAnalysis();

    } catch (error) {

        get("analysisStatus").textContent =
            error.message;

        console.error(error);
    }
}


// Create answer row

function createAnswerRow(label, answer, className) {

    const row = createElement(
        "div",
        `answer-row ${className || ""}`
    );

    row.append(

        createElement(
            "span",
            "",
            label
        ),

        createElement(
            "strong",
            "",
            answer
        )

    );

    return row;
}


// Safely highlight evidence in passage

function highlightPassage(container, passage, quote) {

    const text =
        typeof passage === "string"
            ? passage
            : "";

    const evidence =
        typeof quote === "string"
            ? quote
            : "";

    container.replaceChildren();

    if (!evidence) {

        container.textContent = text;

        return;
    }

    const index = text.indexOf(evidence);

    if (index === -1) {

        container.textContent = text;

        return;
    }

    container.append(
        document.createTextNode(
            text.slice(0, index)
        )
    );

    const mark = createElement(
        "mark",
        "",
        text.slice(
            index,
            index + evidence.length
        )
    );

    container.append(mark);

    container.append(
        document.createTextNode(
            text.slice(
                index + evidence.length
            )
        )
    );
}


// Create question analysis card

function createQuestionCard(question, part, number) {

    const card = createElement(
        "article",
        "question-card"
    );

    const statuses = {
        correct: "Correct",
        incorrect: "Incorrect",
        unanswered: "Skipped"
    };

    const status =
        Object.prototype.hasOwnProperty.call(
            statuses,
            question.answer_status
        )
            ? question.answer_status
            : "unanswered";

    const header = createElement(
        "div",
        "question-header"
    );

    header.append(

        createElement(
            "h3",
            "",
            `Question ${number}`
        ),

        createElement(
            "span",
            `question-status ${status}`,
            statuses[status]
        )

    );

    const questionText = createElement(
        "p",
        "question-text",
        question.text
    );

    const userAnswer =
        typeof question.user_answer === "string" &&
        question.user_answer.trim()
            ? question.user_answer
            : "Not answered";

    const correctAnswer =
        Array.isArray(question.correct_answers)
            ? question.correct_answers
                .filter(value => typeof value === "string")
                .join(" / ")
            : "Unavailable";

    card.append(

        header,

        questionText,

        createAnswerRow(
            "Your answer",
            userAnswer,
            status === "correct"
                ? "good"
                : status === "incorrect"
                    ? "bad"
                    : ""
        ),

        createAnswerRow(
            "Correct answer",
            correctAnswer,
            "good"
        )

    );

    // Explanation

    card.append(createAdvancedExplanation(question));
const quote =
    question.evidence?.type === "text" &&
    typeof question.evidence.quote === "string"
        ? question.evidence.quote
        : "";
    // Expandable passage

    if (part.passage) {

        const details = createElement(
            "details",
            "passage-details"
        );

        const summary = createElement(
            "summary",
            "",
            "View reading passage"
        );

        const passage = createElement(
            "div",
            "passage-text"
        );

        highlightPassage(
            passage,
            part.passage,
            quote
        );

        details.append(
            summary,
            passage
        );

        card.append(details);
    }

    return card;
}


// Render question analysis

function renderAnalysis() {
    if (
    analysisParts.length > 0 &&
    analysisParts.some(part => part.passage)
) {
    renderAdvancedAnalysis();
    return;
}

get("advancedAnalysis").hidden = true;
get("analysisList").hidden = false;

    const list = get("analysisList");

    list.replaceChildren();

    let questionNumber = 0;

    let visibleCount = 0;

    for (const part of analysisParts) {

        for (const question of part.questions) {

            questionNumber++;

            if (
                activeFilter !== "all" &&
                question.answer_status !== activeFilter
            ) {
                continue;
            }

            list.append(
                createQuestionCard(
                    question,
                    part,
                    questionNumber
                )
            );

            visibleCount++;
        }
    }

    get("analysisStatus").textContent =
        visibleCount === 0
            ? "No questions in this category."
            : "";

}


// Filter controls

document.querySelectorAll(".filter")
    .forEach(button => {

        button.addEventListener("click", () => {

            activeFilter = button.dataset.filter;

            document.querySelectorAll(".filter")
                .forEach(item => {

                    const selected = item === button;

                    item.classList.toggle(
                        "active",
                        selected
                    );

                    item.setAttribute(
                        "aria-pressed",
                        String(selected)
                    );

                });

            renderAnalysis();

        });

    });


// Initialize

loadResults();
// Advanced Reading Analysis

let advancedQuestions = [];

let advancedQuestionIndex = 0;

let selectedAnalysisQuestionId = null;


// Prepare questions for advanced analysis

function renderAdvancedAnalysis() {

    let number = 0;

    advancedQuestions = analysisParts.flatMap(
        part => part.questions.map(question => ({
            question,
            part,
            number: ++number
        }))
    ).filter(item =>

        activeFilter === "all" ||

        item.question.answer_status === activeFilter

    );

    get("analysisList").hidden = true;

    get("advancedAnalysis").hidden =
        advancedQuestions.length === 0;

    if (advancedQuestions.length === 0) {

        get("analysisStatus").textContent =
            "No questions in this category.";

        return;
    }

    get("analysisStatus").textContent = "";

    const previousIndex =
        advancedQuestions.findIndex(
            item =>
                String(item.question.id) ===
                selectedAnalysisQuestionId
        );

    advancedQuestionIndex =
        previousIndex >= 0 ? previousIndex : 0;

    showAdvancedQuestion();
}


// Split passage into paragraphs

function splitAnalysisParagraphs(passage) {

    if (typeof passage !== "string") {
        return [];
    }

    return passage
        .split(/\r?\n\s*\r?\n/)
        .map(paragraph =>
            paragraph
                .replace(/\s+/g, " ")
                .trim()
        )
        .filter(Boolean);
}


// Display selected passage

function renderAdvancedPassage(part, question) {

    const container =
        get("analysisPassageContent");

    container.replaceChildren();

    get("analysisPassageTitle").textContent =
        part.title || "Reading Passage";

    const paragraphs =
        splitAnalysisParagraphs(part.passage);

    const quote =
        question.evidence?.type === "text" &&
        typeof question.evidence.quote === "string"
            ? question.evidence.quote
                .replace(/\s+/g, " ")
                .trim()
            : "";

    let firstEvidence = null;

    paragraphs.forEach((paragraph, index) => {

        const element = createElement(
            "div",
            "analysis-paragraph"
        );

        const label = createElement(
            "span",
            "analysis-paragraph-label",
            `Paragraph ${index + 1}`
        );

        const text = createElement(
            "div",
            "analysis-paragraph-text"
        );

        const hasEvidence =
            quote !== "" &&
            paragraph.includes(quote);

        if (hasEvidence) {

            element.classList.add(
                "evidence-active"
            );

            highlightPassage(
                text,
                paragraph,
                quote
            );

            if (!firstEvidence) {
                firstEvidence = element;
            }

        } else {

            text.textContent = paragraph;
        }

        element.append(label, text);

        container.append(element);

    });

    const panel = container.closest(
        ".analysis-passage-panel"
    );

    if (panel) {

        if (firstEvidence) {

            const top =
                firstEvidence.getBoundingClientRect().top -
                panel.getBoundingClientRect().top +
                panel.scrollTop - 20;

            panel.scrollTo({
                top,
                behavior: "smooth"
            });

        } else {

            panel.scrollTop = 0;
        }
    }
}


// Display current question

function showAdvancedQuestion() {

    const item =
        advancedQuestions[advancedQuestionIndex];

    if (!item) return;

    selectedAnalysisQuestionId =
        String(item.question.id);

    renderAdvancedPassage(
        item.part,
        item.question
    );

    const questionContainer =
        get("analysisQuestionContent");

    questionContainer.replaceChildren();

    const questionCard = createQuestionCard(
        item.question,
        item.part,
        item.number
    );

    // Passage is already displayed on the left

    questionCard
        .querySelector(".passage-details")
        ?.remove();

    questionContainer.append(questionCard);

    get("analysisQuestionCounter").textContent =
        `${advancedQuestionIndex + 1} / ` +
        `${advancedQuestions.length}`;

    get("analysisPrevious").disabled =
        advancedQuestionIndex === 0;

    get("analysisNext").disabled =
        advancedQuestionIndex ===
        advancedQuestions.length - 1;

    renderAdvancedNavigation();
}


// Render navigation buttons

function renderAdvancedNavigation() {

    const container =
        get("analysisQuestionNavigation");

    container.replaceChildren();

    advancedQuestions.forEach((item, index) => {

        const status =
            item.question.answer_status;

        const safeStatus = [
            "correct",
            "incorrect",
            "unanswered"
        ].includes(status)
            ? status
            : "unanswered";

        const button = createElement(
            "button",
            `analysis-nav-button ${safeStatus}`,
            item.number
        );

        button.type = "button";

        button.setAttribute(
            "aria-label",
            `Question ${item.number}: ${safeStatus}`
        );

        if (index === advancedQuestionIndex) {

            button.classList.add("current");

            button.setAttribute(
                "aria-current",
                "true"
            );
        }

        button.addEventListener("click", () => {

            advancedQuestionIndex = index;

            showAdvancedQuestion();

        });

        container.append(button);

    });
}


// Previous question

get("analysisPrevious").addEventListener(
    "click",
    () => {

        if (advancedQuestionIndex > 0) {

            advancedQuestionIndex--;

            showAdvancedQuestion();
        }
    }
);


// Next question

get("analysisNext").addEventListener(
    "click",
    () => {

        if (
            advancedQuestionIndex <
            advancedQuestions.length - 1
        ) {

            advancedQuestionIndex++;

            showAdvancedQuestion();
        }
    }
);
// Structured answer explanation

function createAdvancedExplanation(question) {

    const details =
        question.explanation_details || {};

    const container = createElement(
        "section",
        "advanced-explanation"
    );

    // Header

    const header = createElement(
        "div",
        "explanation-header"
    );

    const icon = createElement(
        "span",
        "explanation-icon",
        "💡"
    );

    const heading = createElement(
        "div",
        "explanation-heading"
    );

    heading.append(

        createElement(
            "h4",
            "",
            "Answer Explanation"
        ),

        createElement(
            "p",
            "",
            "Understand the logic behind the answer"
        )

    );

    header.append(icon, heading);

    container.append(header);

    // Main explanation

    const reason = createElement(
        "div",
        "explanation-reason"
    );

    reason.append(

        createElement(
            "h4",
            "",
            details.title || "Why is this the correct answer?"
        ),

        createElement(
            "p",
            "",
            details.reason ||
            question.explanation ||
            "No explanation available."
        )

    );

    container.append(reason);

    // Compare question and original passage

    if (
        typeof details.comparison?.question === "string" &&
        typeof details.comparison?.passage === "string"
    ) {

        const comparison = createElement(
            "div",
            "explanation-comparison"
        );

        const statement = createElement(
            "div",
            "comparison-item"
        );

        statement.append(

            createElement(
                "span",
                "comparison-label",
                "QUESTION STATEMENT"
            ),

            createElement(
                "p",
                "",
                details.comparison.question
            )

        );

        const passage = createElement(
            "div",
            "comparison-item original-passage"
        );

        passage.append(

            createElement(
                "span",
                "comparison-label",
                "ORIGINAL PASSAGE"
            ),

            createElement(
                "p",
                "",
                details.comparison.passage
            )

        );

        comparison.append(
            statement,
            passage
        );

        container.append(comparison);
    }

    // Key vocabulary

    if (
        Array.isArray(details.vocabulary) &&
        details.vocabulary.length > 0
    ) {

        const vocabulary = createElement(
            "div",
            "explanation-vocabulary"
        );

        vocabulary.append(

            createElement(
                "h4",
                "",
                "Key Vocabulary"
            )

        );

        details.vocabulary.forEach(item => {

            if (
                typeof item?.word !== "string" ||
                typeof item?.meaning !== "string"
            ) {
                return;
            }

            const wordRow = createElement(
                "div",
                "vocabulary-item"
            );

            wordRow.append(

                createElement(
                    "strong",
                    "",
                    item.word
                ),

                createElement(
                    "span",
                    "",
                    item.meaning
                )

            );

            vocabulary.append(wordRow);

        });

        container.append(vocabulary);
    }

    // Exam strategy

    if (typeof details.strategy === "string") {

        const strategy = createElement(
            "div",
            "explanation-strategy"
        );

        strategy.append(

            createElement(
                "h4",
                "",
                "Exam Strategy"
            ),

            createElement(
                "p",
                "",
                details.strategy
            )

        );

        container.append(strategy);
    }

    return container;
}