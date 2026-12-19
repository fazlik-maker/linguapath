
const lesson = window.lessonData;

const levelElement = document.getElementById("lessonLevel");
const titleElement = document.getElementById("lessonTitle");
const descriptionElement = document.getElementById("lessonDescription");
const vocabularyList = document.getElementById("vocabularyList");
const grammarContent = document.getElementById("grammarContent");
const quizContainer = document.getElementById("quizContainer");
const checkButton = document.getElementById("checkAnswers");
const quizResult = document.getElementById("quizResult");

function createElement(tag, text, className) {
    const element = document.createElement(tag);

    if (text !== undefined) {
        element.textContent = text;
    }

    if (className) {
        element.className = className;
    }

    return element;
}

function renderLesson() {
    if (!lesson) {
        titleElement.textContent = "Урок не найден";
        checkButton.disabled = true;
        return;
    }

    document.title = lesson.title + " — LinguaPath";

    levelElement.textContent = lesson.level;
    titleElement.textContent = lesson.title;
    descriptionElement.textContent = lesson.description;

    renderVocabulary();
    renderGrammar();
    renderQuiz();
    window.LinguaAnalytics?.track("lesson_started");
}

function renderVocabulary() {
    vocabularyList.replaceChildren();

    lesson.vocabulary.forEach(item => {
        const card = createElement("div", undefined, "vocabulary-card");

        card.append(
            createElement("h3", item.word),
            createElement("p", item.meaning),
            createElement("small", item.example)
        );

        vocabularyList.appendChild(card);
    });
}

function renderGrammar() {
    grammarContent.replaceChildren();

    const box = createElement("div", undefined, "grammar-box");

    box.append(
        createElement("h3", lesson.grammar.title),
        createElement("p", lesson.grammar.explanation)
    );

    const examples = createElement("ul");

    lesson.grammar.examples.forEach(example => {
        examples.appendChild(createElement("li", example));
    });

    box.appendChild(examples);
    grammarContent.appendChild(box);
}

function renderQuiz() {
    quizContainer.replaceChildren();

    lesson.questions.forEach((question, index) => {
        const card = createElement("div", undefined, "question-card");

        card.appendChild(
            createElement("h3", `${index + 1}. ${question.question}`)
        );

        question.options.forEach((option, optionIndex) => {
            const label = createElement("label", undefined, "answer-option");
            const input = document.createElement("input");

            input.type = "radio";
            input.name = `question-${index}`;
            input.value = optionIndex;

            label.append(
                input,
                createElement("span", option)
            );

            card.appendChild(label);
        });

        const feedback = createElement(
            "div",
            undefined,
            "answer-feedback"
        );

        feedback.id = `feedback-${index}`;
        feedback.setAttribute("aria-live", "polite");

        card.appendChild(feedback);
        quizContainer.appendChild(card);
    });
}

function checkAnswers() {
    let score = 0;
    let answered = 0;

    lesson.questions.forEach((question, index) => {
        const selected = document.querySelector(
            `input[name="question-${index}"]:checked`
        );

        const feedback = document.getElementById(
            `feedback-${index}`
        );

        feedback.className = "answer-feedback";

        if (!selected) {
            feedback.textContent = "Выбери ответ.";
            return;
        }

        answered++;

        const isCorrect = Number(selected.value) === question.answer;

        if (isCorrect) {
            score++;
            feedback.classList.add("feedback-correct");
            feedback.textContent = "✓ Правильно! " + question.explanation;
        } else {
            feedback.classList.add("feedback-incorrect");
            feedback.textContent =
                "✗ Неправильно. Верный ответ: " +
                question.options[question.answer] +
                ". " + question.explanation;
        }
    });

    if (answered < lesson.questions.length) {
        quizResult.textContent =
            `Ответь на все вопросы (${answered}/${lesson.questions.length}).`;
        return;
    }

    const percentage = Math.round(
        (score / lesson.questions.length) * 100
    );

    quizResult.textContent =
        `Твой результат: ${score}/${lesson.questions.length} (${percentage}%)`;

    const storageKey = `linguapath-lesson-${lesson.id}`;

    const previous = JSON.parse(
        localStorage.getItem(storageKey) || "null"
    );

    const bestScore = Math.max(
        previous?.bestScore || 0,
        percentage
    );

    localStorage.setItem(storageKey, JSON.stringify({
        lessonId: lesson.id,
        bestScore: bestScore,
        lastScore: percentage,
        completed: bestScore >= 80,
        updatedAt: new Date().toISOString()
    }));

   
if (percentage >= 80) {
    quizResult.textContent += " 🎉 Урок пройден!";

    if (!previous?.completed) {
        window.LinguaAnalytics?.track("lesson_completed");
    }

} else {
    quizResult.textContent += " Попробуй ещё раз!";
}

}

checkButton.addEventListener("click", checkAnswers);

renderLesson();
