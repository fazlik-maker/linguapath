const params = new URLSearchParams(location.search);

const mockNumber = Number(params.get("mock"));
const sectionName = params.get("section");

const get = id => document.getElementById(id);

let sessionId = null;
let questions = [];
let answers = new Map();
let currentIndex = 0;

let deadline = 0;
let timerInterval = null;

let finishing = false;
let finished = false;

let saveQueue = Promise.resolve();
const failedAnswers = new Map();


// API helper

async function api(url, method = "GET", body) {

    const options = {
        method,
        cache: "no-store"
    };

    if (body !== undefined) {
        options.headers = {
            "Content-Type": "application/json"
        };

        options.body = JSON.stringify(body);
    }

    const response = await fetch(url, options);
    const data = await response.json();

    if (!response.ok || !data.success) {

        const error = new Error(
            data.message || "Request failed"
        );

        error.code = data.code;

        throw error;
    }

    return data;
}


// Initialize exam

async function initializeExam() {

    try {

        if (
            !Number.isSafeInteger(mockNumber) ||
            mockNumber <= 0 ||
            sectionName !== "reading"
        ) {
            throw new Error(
                "This exam type is not supported yet."
            );
        }

        const content = await api(
            `/api/mock-tests/${mockNumber}/sections/${sectionName}`
        );

        questions = content.section.parts.flatMap(
            part => part.questions.map(question => ({
                ...question,
                part
            }))
        );

        if (questions.length === 0) {
            throw new Error("No questions available");
        }

        const started = await api(
            "/api/exam-sessions/start",
            "POST",
            {
                mockNumber,
                section: sectionName
            }
        );

        sessionId = started.session.id;

        const recovered = await api(
            `/api/exam-sessions/${sessionId}/answers`
        );

        recovered.answers.forEach(item => {

            answers.set(
                String(item.question_id),
                item.answer
            );

        });

        get("examTitle").textContent =
            content.section.title;

        deadline =
            performance.now() +
            recovered.session.remaining_seconds * 1000;

        get("examStatus").textContent = "";

        get("examContent").hidden = false;

        renderQuestion();

        timerInterval = setInterval(
            updateTimer,
            250
        );

        updateTimer();

    } catch (error) {

        get("examStatus").textContent =
            error.message;

        console.error(error);
    }
}


// Render current question

function renderQuestion() {

    const question = questions[currentIndex];

    if (!question) return;

    get("partTitle").textContent =
        question.part.title || "Reading Passage";

    get("partInstructions").textContent =
        question.part.instructions || "";

    get("passage").textContent =
        question.part.passage || "";

    get("questionNumber").textContent =
        `Question ${currentIndex + 1} of ${questions.length}`;

    get("questionText").textContent =
        question.text;

    const optionsContainer =
        get("answerOptions");

    optionsContainer.replaceChildren();

    const questionId = String(question.id);

    const selectedAnswer =
        answers.get(questionId) || "";

    if (question.options.length > 0) {

        question.options.forEach(option => {

            const label =
                document.createElement("label");

            label.className = "answer-option";

            const input =
                document.createElement("input");

            input.type = "radio";
            input.name = "examAnswer";
            input.value = option;

            input.checked =
                selectedAnswer === option;

            input.disabled = finishing || finished;

            input.addEventListener("change", () => {

                saveAnswer(
                    questionId,
                    option
                );

            });

            const text =
                document.createElement("span");

            text.textContent = option;

            label.append(input, text);

            optionsContainer.append(label);
        });

    } else {

        const input =
            document.createElement("input");

        input.type = "text";

        input.className = "text-answer";

        input.placeholder = "Enter your answer";

        input.value = selectedAnswer;

        input.maxLength = 2000;

        input.disabled = finishing || finished;

        input.addEventListener("change", () => {

            saveAnswer(
                questionId,
                input.value
            );

        });

        optionsContainer.append(input);
    }

    get("previousButton").disabled =
        currentIndex === 0 || finishing;

    get("nextButton").disabled =
        currentIndex === questions.length - 1 ||
        finishing;

    renderNavigation();
}


// Render question navigation

function renderNavigation() {

    const navigation =
        get("questionNavigation");

    navigation.replaceChildren();

    let answeredCount = 0;

    questions.forEach((question, index) => {

        const button =
            document.createElement("button");

        button.type = "button";

        button.className = "question-nav";

        button.textContent = index + 1;

        const answer =
            answers.get(String(question.id));

        if (
            typeof answer === "string" &&
            answer.trim() !== ""
        ) {
            button.classList.add("answered");
            answeredCount++;
        }

        if (index === currentIndex) {
            button.classList.add("current");
        }

        button.disabled = finishing || finished;

        button.addEventListener("click", () => {

            currentIndex = index;

            renderQuestion();
        });

        navigation.append(button);
    });

    get("answeredCount").textContent =
        `${answeredCount} / ${questions.length} answered`;
}


// Save answer to PostgreSQL

function saveAnswer(questionId, answer) {

    if (finishing || finished) return;

    answers.set(questionId, answer);

    renderNavigation();

    queueAnswerSave(questionId, answer);
}


function queueAnswerSave(questionId, answer) {

    get("saveStatus").textContent =
        "Saving answer...";

    saveQueue = saveQueue.then(async () => {

        try {

            await api(
                `/api/exam-sessions/${sessionId}/answer`,
                "POST",
                {
                    questionId,
                    answer
                }
            );

            failedAnswers.delete(questionId);

            get("saveStatus").textContent =
                failedAnswers.size === 0
                    ? "Answer saved"
                    : "Some answers are not saved";

        } catch (error) {

            failedAnswers.set(questionId, answer);

            get("saveStatus").textContent =
                "Answer not saved. " + error.message;

            console.error(error);
        }

    });
}


// Server-based countdown

function updateTimer() {

    const remaining = Math.max(
        0,
        Math.ceil(
            (deadline - performance.now()) / 1000
        )
    );

    const minutes = Math.floor(remaining / 60);

    const seconds = remaining % 60;

    get("timer").textContent =
        `${String(minutes).padStart(2, "0")}:` +
        `${String(seconds).padStart(2, "0")}`;

    get("timer").classList.toggle(
        "warning",
        remaining <= 60
    );

    if (remaining === 0) {

        clearInterval(timerInterval);

        if (!finishing && !finished) {

            finishExam(true);
        }
    }
}


// Enable or disable exam controls

function setExamLocked(locked) {

    get("finishButton").disabled = locked;

    document.querySelectorAll(
        "#answerOptions input"
    ).forEach(input => {

        input.disabled = locked;

    });

    get("previousButton").disabled =
        locked || currentIndex === 0;

    get("nextButton").disabled =
        locked ||
        currentIndex === questions.length - 1;

    renderNavigation();
}


// Finish exam

async function finishExam(timedOut = false) {

    if (finishing || finished) return;

    if (!timedOut) {

        const confirmed = window.confirm(
            "Are you sure you want to finish the exam?"
        );

        if (!confirmed) return;
    }

    finishing = true;

    setExamLocked(true);

    get("examStatus").textContent =
        "Finishing exam...";

    try {

        // Wait for pending saves

        await saveQueue;

        // Retry failed saves if time remains

        if (performance.now() < deadline) {

            for (const [id, answer] of failedAnswers) {

                queueAnswerSave(id, answer);
            }

            await saveQueue;
        }

        if (
            failedAnswers.size > 0 &&
            performance.now() < deadline
        ) {
            throw new Error(
                "Some answers are not saved. Please retry."
            );
        }

        await api(
            `/api/exam-sessions/${sessionId}/finish`,
            "POST"
        );

        finished = true;

        clearInterval(timerInterval);

        get("examContent").hidden = true;
        get("resultPanel").hidden = false;

        get("examStatus").textContent =
            failedAnswers.size > 0
                ? "Time expired. Unsaved answers were not accepted."
                : "";

        await scoreAndShowResult();

    } catch (error) {

        finishing = false;

        setExamLocked(
            performance.now() >= deadline
        );

        // Allow another finish request

        get("finishButton").disabled = false;

        get("examStatus").textContent =
            error.message;

        if (performance.now() >= deadline) {

            get("finishButton").textContent =
                "Retry Finish";
        }

        console.error(error);
    }
}


// Score and display result

async function scoreAndShowResult() {

    const retryButton =
        get("retryScoreButton");

    retryButton.hidden = true;
    retryButton.disabled = true;

    try {

        get("resultSummary").textContent =
            "Calculating your result...";

        await api(
            `/api/exam-sessions/${sessionId}/score`,
            "POST"
        );

        const data = await api(
            `/api/exam-sessions/${sessionId}/results`
        );

        if (!data.result) {
            throw new Error("Result is not ready");
        }

        const result = data.result;

        window.location.replace(
    `exam-results.html?session=${encodeURIComponent(sessionId)}`
);

    } catch (error) {

        get("resultSummary").textContent =
            "Exam completed, but scoring failed. " +
            error.message;

        retryButton.hidden = false;
        retryButton.disabled = false;

        console.error(error);
    }
}


// Navigation buttons

get("previousButton").addEventListener(
    "click",
    () => {

        if (!finishing && currentIndex > 0) {

            currentIndex--;

            renderQuestion();
        }
    }
);


get("nextButton").addEventListener(
    "click",
    () => {

        if (
            !finishing &&
            currentIndex < questions.length - 1
        ) {

            currentIndex++;

            renderQuestion();
        }
    }
);


get("finishButton").addEventListener(
    "click",
    () => finishExam(
        performance.now() >= deadline
    )
);


get("retryScoreButton").addEventListener(
    "click",
    scoreAndShowResult
);


// Start

initializeExam();