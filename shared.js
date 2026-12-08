export const DEFAULT_SETTINGS = Object.freeze({
    minMinutes: 5,
    maxMinutes: 120,
    defaultMinutes: 25,
    stepMinutes: 5,
    notificationsEnabled: true
});

export const STORAGE_KEY = "focusTimerState";

export const ALARMS = Object.freeze({
    END: "focus-timer-end",
    BADGE: "focus-timer-badge"
});

export const ACTIONS = Object.freeze({
    START: "START_FOCUS",
    STOP: "STOP_FOCUS",
    GET_STATE: "GET_STATE",
    SAVE_SETTINGS: "SAVE_SETTINGS"
});

export const STATUS = Object.freeze({
    RUNNING: "running",
    COMPLETED: "completed",
    STOPPED: "stopped"
});

export async function getState() {
    const result = await chrome.storage.local.get(STORAGE_KEY);
    const stored = result[STORAGE_KEY] ?? {};

    return {
        schemaVersion: 1,
        settings: {
            ...DEFAULT_SETTINGS,
            ...stored.settings,
            stepMinutes: DEFAULT_SETTINGS.stepMinutes
        },
        activeSession: stored.activeSession ?? null,
        activities: stored.activities ?? []
    };
}

export async function saveState(state) {
    await chrome.storage.local.set({
        [STORAGE_KEY]: state
    });
}

export async function sendMessage(action, payload = {}) {
    const response = await chrome.runtime.sendMessage({
        action,
        payload
    });

    if (!response?.success) {
        throw new Error(
            response?.error ?? "An unexpected error occurred."
        );
    }

    return response.data;
}

export function formatCountdown(milliseconds) {
    const totalSeconds = Math.max(
        0,
        Math.ceil(milliseconds / 1000)
    );

    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;

    return `${String(minutes).padStart(2, "0")}:` +
           `${String(seconds).padStart(2, "0")}`;
}

export function formatDuration(seconds) {
    const total = Math.max(0, Math.floor(seconds));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const remainder = total % 60;

    return [
        hours ? `${hours}h` : "",
        minutes ? `${minutes}m` : "",
        remainder ? `${remainder}s` : ""
    ].filter(Boolean).join(" ") || "0s";
}

export function formatDate(value) {
    return new Date(value).toLocaleString();
}

export function validateSettings(settings) {
    const {
        minMinutes,
        maxMinutes,
        defaultMinutes
    } = settings;

    const values = [
        minMinutes,
        maxMinutes,
        defaultMinutes
    ];

    if (!values.every(Number.isInteger)) {
        throw new Error("Durations must be whole numbers.");
    }

    if (minMinutes < 5 || maxMinutes > 1440) {
        throw new Error(
            "Durations must be between 5 and 1440 minutes."
        );
    }

    if (minMinutes > maxMinutes) {
        throw new Error(
            "Minimum duration cannot exceed maximum duration."
        );
    }

    if (
        defaultMinutes < minMinutes ||
        defaultMinutes > maxMinutes
    ) {
        throw new Error(
            "Default duration must be within the configured range."
        );
    }

    if (values.some(value => value % 5 !== 0)) {
        throw new Error(
            "All durations must be in increments of 5 minutes."
        );
    }

    return {
        minMinutes,
        maxMinutes,
        defaultMinutes,
        stepMinutes: 5,
        notificationsEnabled: Boolean(
            settings.notificationsEnabled
        )
    };
}