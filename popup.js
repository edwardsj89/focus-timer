import {
    ACTIONS,
    STATUS,
    STORAGE_KEY,
    sendMessage,
    formatCountdown,
    formatDuration
} from "./shared.js";

const elements = {
    focusInput: document.getElementById("focusInput"),
    countdown: document.getElementById("countdown"),
    timerStatus: document.getElementById("timerStatus"),
    durationSlider: document.getElementById("durationSlider"),
    durationLabel: document.getElementById("durationLabel"),
    minDurationLabel: document.getElementById("minDurationLabel"),
    maxDurationLabel: document.getElementById("maxDurationLabel"),
    timerButton: document.getElementById("timerButton"),
    settingsButton: document.getElementById("settingsButton"),
    historyButton: document.getElementById("historyButton"),
    errorMessage: document.getElementById("errorMessage"),
    todayDuration: document.getElementById("todayDuration"),
    todaySessions: document.getElementById("todaySessions"),
    recentActivities: document.getElementById("recentActivities")
};

let state = null;
let busy = false;
let refreshing = false;

function showError(error) {
    elements.errorMessage.textContent = error?.message ?? "";
}

function updateControls() {
    const isRunning = Boolean(state?.activeSession);

    elements.focusInput.disabled = isRunning || busy;
    elements.durationSlider.disabled = isRunning || busy;
    elements.timerButton.disabled = busy || !state;

    elements.timerButton.textContent = isRunning
        ? "Stop focus"
        : "Start focus";

    elements.timerButton.classList.toggle(
        "danger",
        isRunning
    );

    elements.timerButton.classList.toggle(
        "primary",
        !isRunning
    );

    elements.timerStatus.textContent = isRunning
        ? "Focus session in progress"
        : "Ready to focus";
}

function updateDurationLabel() {
    const minutes = Number(elements.durationSlider.value);

    elements.durationLabel.textContent = `${minutes} minutes`;

    if (!state?.activeSession) {
        elements.countdown.textContent = formatCountdown(
            minutes * 60 * 1000
        );
    }
}

function renderState(newState, initialize = false) {
    const previousSession = state?.activeSession;
    state = newState;

    const settings = state.settings;
    const session = state.activeSession;

    elements.durationSlider.min = settings.minMinutes;
    elements.durationSlider.max = settings.maxMinutes;
    elements.durationSlider.step = settings.stepMinutes;

    elements.minDurationLabel.textContent =
        `${settings.minMinutes} min`;

    elements.maxDurationLabel.textContent =
        `${settings.maxMinutes} min`;

    if (session) {
        elements.focusInput.value = session.focus;

        elements.durationSlider.value =
            session.plannedDurationSeconds / 60;
    } else if (initialize || previousSession) {
        elements.durationSlider.value = settings.defaultMinutes;
        elements.focusInput.value = "";
    }

    updateDurationLabel();

    if (session) {
        elements.durationLabel.textContent =
            `${session.plannedDurationSeconds / 60} minutes`;
    }

    updateControls();
    renderToday();
    updateCountdown();
}

function renderToday() {
    const startOfDay = new Date();

    startOfDay.setHours(0, 0, 0, 0);

    const dayStart = startOfDay.getTime();
    const now = Date.now();

    const activities = state.activities
        .filter(activity =>
            activity.status !== STATUS.RUNNING
        )
        .sort((a, b) => b.startedAt - a.startedAt);

    const today = activities.filter(activity =>
        activity.endedAt > dayStart &&
        activity.startedAt <= now
    );

    // Only count the portion of each session occurring today.
    const totalSeconds = today.reduce((total, activity) => {
        const start = Math.max(activity.startedAt, dayStart);
        const end = Math.min(activity.endedAt, now);

        return total + Math.max(
            0,
            Math.floor((end - start) / 1000)
        );
    }, 0);

    elements.todayDuration.textContent =
        formatDuration(totalSeconds);

    elements.todaySessions.textContent = today.length;

    elements.recentActivities.replaceChildren();

    if (today.length === 0) {
        const empty = document.createElement("p");

        empty.className = "muted";
        empty.textContent = "No finished focus sessions today.";

        elements.recentActivities.appendChild(empty);
        return;
    }

    for (const activity of today.slice(0, 3)) {
        const row = document.createElement("div");
        row.className = "activity-row";

        const description = document.createElement("div");
        description.className = "activity-description";

        const title = document.createElement("strong");
        title.textContent = activity.focus;

        const detail = document.createElement("span");
        detail.className = "muted small-text";

        const time = new Date(activity.startedAt)
            .toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit"
            });

        detail.textContent = `${time} · ${activity.status}`;

        const duration = document.createElement("strong");

        duration.textContent = formatDuration(
            activity.actualDurationSeconds
        );

        description.append(title, detail);
        row.append(description, duration);

        elements.recentActivities.appendChild(row);
    }
}

async function refreshState() {
    if (refreshing) {
        return;
    }

    refreshing = true;

    try {
        const newState = await sendMessage(ACTIONS.GET_STATE);
        renderState(newState);
    } catch (error) {
        showError(error);
    } finally {
        refreshing = false;
    }
}

function updateCountdown() {
    const session = state?.activeSession;

    if (!session) {
        return;
    }

    const remaining = session.scheduledEndAt - Date.now();

    elements.countdown.textContent =
        formatCountdown(remaining);

    if (remaining <= 0) {
        void refreshState();
    }
}

elements.durationSlider.addEventListener(
    "input",
    updateDurationLabel
);

elements.timerButton.addEventListener("click", async () => {
    if (busy || !state) {
        return;
    }

    busy = true;
    showError(null);
    updateControls();

    try {
        const newState = state.activeSession
            ? await sendMessage(ACTIONS.STOP)
            : await sendMessage(ACTIONS.START, {
                focus: elements.focusInput.value,
                minutes: Number(elements.durationSlider.value)
            });

        renderState(newState);
    } catch (error) {
        showError(error);
        await refreshState();
    } finally {
        busy = false;
        updateControls();
    }
});

elements.settingsButton.addEventListener("click", () => {
    void chrome.runtime.openOptionsPage();
});

elements.historyButton.addEventListener("click", () => {
    void chrome.tabs.create({
        url: chrome.runtime.getURL("history.html")
    });
});

chrome.storage.onChanged.addListener((changes, area) => {
    if (
        area === "local" &&
        changes[STORAGE_KEY]?.newValue
    ) {
        renderState(changes[STORAGE_KEY].newValue);
    }
});

async function initialize() {
    try {
        const initialState = await sendMessage(
            ACTIONS.GET_STATE
        );

        renderState(initialState, true);

        setInterval(updateCountdown, 250);
    } catch (error) {
        showError(error);
        elements.timerButton.disabled = true;
    }
}

void initialize();