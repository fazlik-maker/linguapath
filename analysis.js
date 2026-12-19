
let test = window.mockTestData;
let result = JSON.parse(
    localStorage.getItem("linguapath-latest-result") || "null"
);

const scoreElement = document.getElementById("analysisScore");
const passageTitleElement = document.getElementById(
    "analysisPassageTitle"
);
const passageElement = document.getElementById("analysisPassage");
const questionsElement = document.getElementById("analysisQuestions");

function makeElement(tag, text, className) {
    const element = document.createElement(tag);

    if (text !== undefined) {
        element.textContent = text;
    }

    if (className) {
        element.className = className;
    }

    return element;
}

function renderEvidence(question) {
    passageElement.replaceChildren();

    test.passage.paragraphs.forEach(paragraph => {
        const p = document.createElement("p");
        const evidence = question.evidence;

        if (!evidence || evidence.paragraphId !== paragraph.id) {
            p.textContent = paragraph.text;
        } else {
            const start = paragraph.text.indexOf(evidence.text);

            if (start === -1) {
                p.textContent = paragraph.text;
            } else {
                const before = paragraph.text.slice(0, start);
                const after = paragraph.text.slice(
                    start + evidence.text.length
                );

                const highlight = makeElement(
                    "mark",
                    evidence.text,
                    "evidence"
                );

                const answer = result.answers.find(
                    item => item.questionId === question.id
                );

                if (!answer?.isCorrect) {
                    highlight.classList.add("wrong-answer");
                }

                p.append(
                    document.createTextNode(before),
                    highlight,
                    document.createTextNode(after)
                );
            }
        }

        passageElement.appendChild(p);
    });
}

function selectQuestion(questionId) {
    const question = test.questions.find(
        item => item.id === questionId
    );

    if (!question) return;

    document.querySelectorAll(".analysis-question").forEach(
        card => {
            card.classList.toggle(
                "active",
                card.dataset.questionId === questionId
            );
        }
    );

    renderEvidence(question);
}

function renderAnalysis() {
    if (!result || result.testId !== test.id) {
        questionsElement.textContent =
            "No matching test result found. Please complete the test.";
        return;
    }

    scoreElement.textContent =
        `${result.correct}/${result.total} · ${result.percentage}%`;

    passageTitleElement.textContent = test.passage.title;

    test.questions.forEach((question, index) => {
        const answer = result.answers.find(
            item => item.questionId === question.id
        );

        const isCorrect = answer?.isCorrect === true;

        const card = makeElement(
            "article",
            undefined,
            "analysis-question " + (
                isCorrect ? "correct" : "incorrect"
            )
        );

        card.dataset.questionId = question.id;

        card.appendChild(
            makeElement(
                "h3",
                `${index + 1}. ${question.prompt}`
            )
        );

        const yourAnswer = makeElement(
            "p",
            "Your answer: " +
            (answer?.selectedAnswer ?? "Not answered"),
            isCorrect ? "answer-good" : "answer-bad"
        );

        const correctAnswer = makeElement(
            "p",
            "Correct answer: " + question.correctAnswer,
            "answer-good"
        );

        const explanation = makeElement(
            "div",
            question.explanation,
            "answer-explanation"
        );

        const button = makeElement(
            "button",
            "Show evidence in passage",
            "review-button"
        );

        button.type = "button";
        button.addEventListener("click", () => {
            selectQuestion(question.id);
            passageElement.scrollIntoView({
                behavior: "smooth",
                block: "nearest"
            });
        });

        card.append(
            yourAnswer,
            correctAnswer,
            explanation,
            button
        );

        questionsElement.appendChild(card);
    });

    if (test.questions.length > 0) {
        selectQuestion(test.questions[0].id);
    }
}


async function initializeAnalysis() {
    const params = new URLSearchParams(
        window.location.search
    );

    const attemptId = params.get("attempt");

    if (!attemptId) {
        renderAnalysis();
        return;
    }

    try {
        const response = await fetch(
            "/api/attempts/" +
            encodeURIComponent(attemptId),
            {
                cache: "no-store"
            }
        );

        if (response.status === 401) {
            window.location.replace("login.html");
            return;
        }

        if (!response.ok) {
            throw new Error(
                "Unable to load this test attempt."
            );
        }

        const data = await response.json();
        const savedAttempt = data.attempt;

        test = {
            id: savedAttempt.test_id,
            section: savedAttempt.section,
            passage: data.passage,

            questions: data.answers.map(answer => ({
                id: answer.question_id,
                prompt: answer.question_text,
                correctAnswer: answer.correct_answer,
                explanation: answer.explanation,
                evidence: answer.evidence
            }))
        };

        result = {
            testId: savedAttempt.test_id,
            section: savedAttempt.section,
            correct: savedAttempt.correct_answers,
            total: savedAttempt.total_questions,

            percentage: Math.round(
                savedAttempt.correct_answers /
                savedAttempt.total_questions * 100
            ),

            answers: data.answers.map(answer => ({
                questionId: answer.question_id,
                selectedAnswer: answer.selected_answer,
                isCorrect: answer.is_correct
            }))
        };

        const backLink = document.querySelector(
            'a[href="results.html"]'
        );

        if (backLink) {
            backLink.href = "dashboard.html";
            backLink.textContent = "← Back to Dashboard";
        }

        renderAnalysis();

    } catch (error) {
        questionsElement.textContent =
            "Unable to open this saved test.";

        console.error(error);
    }
}

initializeAnalysis();

