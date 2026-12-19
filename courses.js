

function openLevel(level) {
    if (level === "A1") {
        window.location.href = "lesson.html";
        return;
    }

    alert(
        "Уроки уровня " + level +
        " находятся в разработке."
    );
}


const courseTranslations = {
    ru: {
        coursesPageTitle: "Изучай английский шаг за шагом",
        coursesPageDesc: "Выбери свой уровень и начни обучение. Каждый уровень включает уроки, практику и тесты."
    },
    uz: {
        coursesPageTitle: "Ingliz tilini bosqichma-bosqich o'rganing",
        coursesPageDesc: "Darajangizni tanlang va o'rganishni boshlang. Har bir darajada darslar, mashqlar va testlar bo'ladi."
    },
    en: {
        coursesPageTitle: "Learn English Step by Step",
        coursesPageDesc: "Choose your level and start learning. Each level includes lessons, practice, and tests."
    }
};

function updateCourseTranslations(language) {
    document.querySelectorAll("[data-i18n]").forEach(element => {
        const key = element.dataset.i18n;
        const translation = courseTranslations[language]?.[key];

        if (translation) {
            element.textContent = translation;
        }
    });
}

const originalChangeLanguage = changeLanguage;

changeLanguage = function(language) {
    originalChangeLanguage(language);
    updateCourseTranslations(language);
};

updateCourseTranslations(languageSelect.value);
