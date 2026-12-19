
window.LinguaTestSync = {
    async getUser() {
        const response = await fetch("/api/auth/me", {
            cache: "no-store"
        });

        if (response.status === 401) {
            return null;
        }

        if (!response.ok) {
            throw new Error("Unable to check account.");
        }

        const data = await response.json();
        return data.user;
    },

    getPending() {
        try {
            return JSON.parse(
                localStorage.getItem(
                    "linguapath-pending-test"
                ) || "null"
            );
        } catch {
            return null;
        }
    },

    async saveResult(result) {
        const response = await fetch("/api/attempts", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                testId: result.testId,
                attemptId: result.attemptId,
                answers: result.answers.map(answer => ({
                    questionId: answer.questionId,
                    selectedAnswer: answer.selectedAnswer
                }))
            })
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(
                data.message || "Unable to save result."
            );
        }

        const pending = this.getPending();

        if (pending?.attemptId === result.attemptId) {
            localStorage.removeItem(
                "linguapath-pending-test"
            );
        }

        return data;
    }
};
