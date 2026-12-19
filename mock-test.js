
const test = window.mockTestData;

const title = document.getElementById("testTitle");
const passageTitle = document.getElementById("passageTitle");
const passageContent = document.getElementById("passageContent");
const questionsContainer = document.getElementById("questionsContainer");
const timerElement = document.getElementById("testTimer");
const submitButton = document.getElementById("submitTest");

const attemptKey = "linguapath-active-" + test.id;
const resultKey = "linguapath-latest-result";

function newAttempt() {
    return {
        attemptId: crypto.randomUUID(),
        testId: test.id,
        startedAt: Date.now(),
        answers: {}
    };
}

let attempt;

try {
    attempt = JSON.parse(localStorage.getItem(attemptKey));
} catch {
    attempt = null;
}

if (!attempt || !attempt.startedAt) {
    attempt = newAttempt();
    localStorage.setItem(attemptKey, JSON.stringify(attempt));
window.LinguaAnalytics?.track("test_started");
}
if (!attempt.attemptId) {
    attempt.attemptId = crypto.randomUUID();

    localStorage.setItem(
        attemptKey,
        JSON.stringify(attempt)
    );
}
function saveAttempt() {
    localStorage.setItem(attemptKey, JSON.stringify(attempt));
}

function renderTest() {
    title.textContent = test.title;
    passageTitle.textContent = test.passage.title;

    test.passage.paragraphs.forEach(paragraph => {
        const p = document.createElement("p");
        p.className = "passage-paragraph";
        p.textContent = paragraph.text;
        passageContent.appendChild(p);
    });

    test.questions.forEach((question, index) => {
        const card = document.createElement("div");
        card.className = "test-question";

        const heading = document.createElement("h3");
        heading.textContent = `${index + 1}. ${question.prompt}`;
        card.appendChild(heading);

        question.options.forEach(option => {
            const label = document.createElement("label");
            label.className = "test-option";

            const input = document.createElement("input");
            input.type = "radio";
            input.name = question.id;
            input.value = option;
            input.checked = attempt.answers[question.id] === option;

            input.addEventListener("change", () => {
                attempt.answers[question.id] = option;
                saveAttempt();
            });

            const text = document.createElement("span");
            text.textContent = option;

            label.append(input, text);
            card.appendChild(label);
        });

        questionsContainer.appendChild(card);
    });
}

let finished = false;

async function finishTest() {
    if (finished) return;
    finished = true;

    let correct = 0;

    const answers = test.questions.map(question => {
        const selected = attempt.answers[question.id] ?? null;
        const isCorrect = selected === question.correctAnswer;

        if (isCorrect) correct++;

        return {
            questionId: question.id,
            selectedAnswer: selected,
            isCorrect
        };
    });

    const result = {
        attemptId: attempt.attemptId,
        testId: test.id,
        section: test.section,
        completedAt: new Date().toISOString(),
        correct,
        total: test.questions.length,
        percentage: Math.round(
            correct / test.questions.length * 100
        ),
        answers
    };

    localStorage.setItem(resultKey, JSON.stringify(result));
    localStorage.removeItem(attemptKey);
window.LinguaAnalytics?.track("test_completed");
    
submitButton.disabled = true;
submitButton.textContent = "Saving results...";

localStorage.setItem(
    "linguapath-pending-test",
    JSON.stringify(result)
);

try {
    const user = await LinguaTestSync.getUser();

    if (user) {
        const saved = await LinguaTestSync.saveResult(result);

        result.serverAttemptId = saved.attemptId;
        result.savedForUser = user.id;

        localStorage.setItem(
            resultKey,
            JSON.stringify(result)
        );
    }
} catch (error) {
    console.error("Sync error:", error.message);
}

window.location.href = "results.html";

}

const deadline = attempt.startedAt + test.durationMinutes * 60000;

function updateTimer() {
    if (finished) return;

    const remaining = Math.max(
        0,
        Math.ceil((deadline - Date.now()) / 1000)
    );

    const minutes = Math.floor(remaining / 60);
    const seconds = remaining % 60;

    timerElement.textContent =
        `${String(minutes).padStart(2, "0")}:` +
        `${String(seconds).padStart(2, "0")}`;

    if (remaining === 0) {
        finishTest();
    }
}

submitButton.addEventListener("click", () => {
    const answered = Object.keys(attempt.answers).length;

    if (answered < test.questions.length) {
        const proceed = confirm(
            `You answered ${answered}/${test.questions.length} questions. Finish anyway?`
        );

        if (!proceed) return;
    } else if (!confirm("Finish the test and see your results?")) {
        return;
    }

    finishTest();
});

renderTest();
updateTimer();

if (!finished) {
    setInterval(updateTimer, 1000);
}
