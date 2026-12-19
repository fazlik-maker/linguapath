
const translations = {
    ru: {
        home: "Главная",
        courses: "Курсы",
        ielts: "IELTS",
        features: "Возможности",
        login: "Войти",
        heroTitle: "Английский для жизни и IELTS",
        heroDescription: "Изучай английский от A1 до C2, готовься к IELTS и отслеживай свой прогресс на одной платформе.",
        startLearning: "Начать обучение",
        exploreIELTS: "Подготовка к IELTS",
        choosePath: "Выбери свой путь",
        choosePathDesc: "Учись для повседневной жизни или готовься к экзамену.",
        everydayDesc: "Грамматика, словарь и разговорный английский для реальных ситуаций.",
        ieltsDesc: "Listening, Reading, Writing и Speaking. Тренируй навыки и готовься к экзамену.",
        explore: "Подробнее →",
        featuresTitle: "Всё для твоего прогресса",
        lessons: "Интерактивные уроки",
        practice: "IELTS Practice",
        aiTutor: "ИИ-преподаватель",
        progress: "Отслеживание прогресса"
    },

    uz: {
        home: "Bosh sahifa",
        courses: "Kurslar",
        ielts: "IELTS",
        features: "Imkoniyatlar",
        login: "Kirish",
        heroTitle: "Hayot va IELTS uchun ingliz tili",
        heroDescription: "A1 dan C2 gacha ingliz tilini o'rganing, IELTS imtihoniga tayyorlaning va natijalaringizni kuzating.",
        startLearning: "O'rganishni boshlash",
        exploreIELTS: "IELTS tayyorgarligi",
        choosePath: "Yo'nalishingizni tanlang",
        choosePathDesc: "Kundalik hayot yoki IELTS imtihoni uchun o'rganing.",
        everydayDesc: "Haqiqiy vaziyatlar uchun grammatika, lug'at va so'zlashuv ingliz tili.",
        ieltsDesc: "Listening, Reading, Writing va Speaking. Ko'nikmalaringizni rivojlantiring.",
        explore: "Batafsil →",
        featuresTitle: "Rivojlanishingiz uchun barcha imkoniyatlar",
        lessons: "Interaktiv darslar",
        practice: "IELTS mashqlari",
        aiTutor: "Sun'iy intellekt o'qituvchisi",
        progress: "Natijalarni kuzatish"
    },

    en: {
        home: "Home",
        courses: "Courses",
        ielts: "IELTS",
        features: "Features",
        login: "Log in",
        heroTitle: "English for Life and IELTS",
        heroDescription: "Learn English from A1 to C2, prepare for IELTS, and track your progress in one place.",
        startLearning: "Start Learning",
        exploreIELTS: "Explore IELTS",
        choosePath: "Choose Your Learning Path",
        choosePathDesc: "Learn English for everyday life or prepare for your exam.",
        everydayDesc: "Grammar, vocabulary, and spoken English for real-life situations.",
        ieltsDesc: "Listening, Reading, Writing, and Speaking. Build your skills and prepare for the exam.",
        explore: "Explore →",
        featuresTitle: "Everything You Need to Improve",
        lessons: "Interactive Lessons",
        practice: "IELTS Practice",
        aiTutor: "AI Tutor",
        progress: "Progress Tracking"
    }
};

const languageSelect = document.getElementById("languageSelect");

function changeLanguage(language) {
    document.documentElement.lang = language;

    document.querySelectorAll("[data-i18n]").forEach(element => {
        const key = element.dataset.i18n;
        if (translations[language][key]) {
            element.textContent = translations[language][key];
        }
    });

    localStorage.setItem("linguapath-language", language);
}

languageSelect.addEventListener("change", () => {
    changeLanguage(languageSelect.value);
});

const savedLanguage = localStorage.getItem("linguapath-language") || "ru";

languageSelect.value = savedLanguage;
changeLanguage(savedLanguage);

(function showWelcomeOnFirstVisit() {
    const welcomeSeen = localStorage.getItem(
        "linguapath-welcome-seen"
    );

    if (welcomeSeen !== "true") {
        window.location.replace("welcome.html");
    }
})();
