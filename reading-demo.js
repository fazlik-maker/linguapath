
module.exports = {
    id: "reading-demo-01",
    title: "IELTS Academic Reading — Demo",
    section: "reading",
    durationMinutes: 10,
    passage: {
        title: "The Future of Urban Libraries",
        paragraphs: [
            {
                id: "p1",
                text: "The Central Library opened in 1995 to provide educational resources for the local community."
            },
            {
                id: "p2",
                text: "Today, visitors can use computers free of charge and access a wide range of digital learning materials."
            },
            {
                id: "p3",
                text: "In 2018, the library expanded its study areas because more students needed quiet places to work."
            },
            {
                id: "p4",
                text: "The library also organizes weekly language classes, although these sessions are not available on Sundays."
            }
        ]
    },
    questions: [
        {
            id: "q1",
            type: "true-false-not-given",
            prompt: "The Central Library opened in 1985.",
            options: ["TRUE", "FALSE", "NOT GIVEN"],
            correctAnswer: "FALSE",
            evidence: {
                paragraphId: "p1",
                text: "opened in 1995"
            },
            explanation: "The passage states that the library opened in 1995, not 1985."
        },
        {
            id: "q2",
            type: "true-false-not-given",
            prompt: "Visitors must pay to use the library computers.",
            options: ["TRUE", "FALSE", "NOT GIVEN"],
            correctAnswer: "FALSE",
            evidence: {
                paragraphId: "p2",
                text: "use computers free of charge"
            },
            explanation: "Free of charge means visitors do not need to pay."
        },
        {
            id: "q3",
            type: "true-false-not-given",
            prompt: "The library expanded its study areas in 2018.",
            options: ["TRUE", "FALSE", "NOT GIVEN"],
            correctAnswer: "TRUE",
            evidence: {
                paragraphId: "p3",
                text: "In 2018, the library expanded its study areas"
            },
            explanation: "This statement is directly supported by the passage."
        },
        {
            id: "q4",
            type: "true-false-not-given",
            prompt: "The library offers language classes on Sundays.",
            options: ["TRUE", "FALSE", "NOT GIVEN"],
            correctAnswer: "FALSE",
            evidence: {
                paragraphId: "p4",
                text: "not available on Sundays"
            },
            explanation: "The passage explicitly states that classes are not available on Sundays."
        },
        {
            id: "q5",
            type: "true-false-not-given",
            prompt: "Most visitors prefer digital books to printed books.",
            options: ["TRUE", "FALSE", "NOT GIVEN"],
            correctAnswer: "NOT GIVEN",
            evidence: null,
            explanation: "The passage does not compare visitors' preferences for digital and printed books."
        }
    ]
};
