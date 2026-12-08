import {
    ACTIONS,
    ALARMS,
    STATUS,
    getState,
    saveState,
    validateSettings
} from "./shared.js";

let operationQueue = Promise.resolve();

function enqueue(operation) {
    const result = operationQueue.then(operation);

    operationQueue = result.catch(error => {
        console.error("Focus Timer:", error);
    });

    return result;
}

async function startSession(payload) {
    const state = await getState();

    if (state.activeSession) {
        throw new Error("A focus session is already running.");
    }

    const focus = String(payload.focus ?? "").trim();
    const minutes = Number(payload.minutes);

    if (!focus) {
        throw new Error("Please enter an area of focus.");
    }

    if (focus.length > 500) {
        throw new Error(
            "Area of focus cannot exceed 500 characters."
        );
    }

    if (
        !Number.isInteger(minutes) ||
        minutes < state.settings.minMinutes ||
        minutes > state.settings.maxMinutes ||
        minutes % state.settings.stepMinutes !== 0
    ) {
        throw new Error("Invalid focus duration.");
    }

    const startedAt = Date.now();

    const session = {
        id: crypto.randomUUID(),
        focus,
        status: STATUS.RUNNING,
        plannedDurationSeconds: minutes * 60,
        startedAt,
        scheduledEndAt: startedAt + minutes * 60 * 1000,
        endedAt: null,
        actualDurationSeconds: null
    };

    state.activeSession = session;

    // Log immediately, rather than waiting for completion.
    state.activities.push({ ...session });

    await saveState(state);
    await configureAlarms(session);
    await updateBadge(session);

    return state;
}

async function finishSession(requestedStatus) {
    const state = await getState();
    const session = state.activeSession;

    if (!session) {
        return state;
    }

    const now = Date.now();

    // An expired session is completed even if Stop is
    // pressed before the completion alarm is processed.
    const status = now >= session.scheduledEndAt
        ? STATUS.COMPLETED
        : requestedStatus;

    const endedAt = status === STATUS.COMPLETED
        ? session.scheduledEndAt
        : Math.max(session.startedAt, now);

    const completedSession = {
        ...session,
        status,
        endedAt,
        actualDurationSeconds: Math.floor(
            (endedAt - session.startedAt) / 1000
        )
    };

    state.activities = state.activities.map(activity =>
        activity.id === session.id
            ? completedSession
            : activity
    );

    state.activeSession = null;

    // Persist the final activity before doing secondary work.
    await saveState(state);

    await chrome.alarms.clear(ALARMS.END);
    await chrome.alarms.clear(ALARMS.BADGE);
    await updateBadge(null);

    if (
        status === STATUS.COMPLETED &&
        state.settings.notificationsEnabled
    ) {
        try {
            await chrome.notifications.create(
                `focus-${session.id}`,
                {
                    type: "basic",
                    iconUrl: "icons/icon128.png",
                    title: "Focus session complete",
                    message: `${session.focus}\n` +
                        `${session.plannedDurationSeconds / 60}` +
                        " minutes completed.",
                    priority: 2
                }
            );
        } catch (error) {
            console.warn("Notification failed:", error);
        }
    }

    return state;
}

async function configureAlarms(session) {
    await chrome.alarms.create(ALARMS.END, {
        when: session.scheduledEndAt
    });

    await chrome.alarms.create(ALARMS.BADGE, {
        periodInMinutes: 0.5
    });
}

async function updateBadge(session) {
    if (!session) {
        await chrome.action.setBadgeText({ text: "" });

        await chrome.action.setTitle({
            title: "Focus Timer"
        });

        return;
    }

    const remainingMilliseconds = Math.max(
        0,
        session.scheduledEndAt - Date.now()
    );

    const remainingMinutes = Math.ceil(
        remainingMilliseconds / 60000
    );

    await chrome.action.setBadgeBackgroundColor({
        color: "#16a34a"
    });

    await chrome.action.setBadgeText({
        text: `${remainingMinutes}m`
    });

    await chrome.action.setTitle({
        title: `${session.focus} — ${remainingMinutes}m remaining`
    });
}

async function reconcileState() {
    const state = await getState();
    const session = state.activeSession;

    if (!session) {
        await chrome.alarms.clear(ALARMS.END);
        await chrome.alarms.clear(ALARMS.BADGE);
        await updateBadge(null);

        return state;
    }

    if (Date.now() >= session.scheduledEndAt) {
        return await finishSession(STATUS.COMPLETED);
    }

    const endAlarm = await chrome.alarms.get(ALARMS.END);
    const badgeAlarm = await chrome.alarms.get(ALARMS.BADGE);

    if (
        !endAlarm ||
        Math.abs(
            endAlarm.scheduledTime - session.scheduledEndAt
        ) > 1000
    ) {
        await chrome.alarms.create(ALARMS.END, {
            when: session.scheduledEndAt
        });
    }

    if (!badgeAlarm) {
        await chrome.alarms.create(ALARMS.BADGE, {
            periodInMinutes: 0.5
        });
    }

    await updateBadge(session);

    return state;
}

async function updateSettings(payload) {
    const state = await getState();

    state.settings = validateSettings(payload);

    await saveState(state);

    return state;
}

chrome.runtime.onMessage.addListener(
    (message, sender, sendResponse) => {
        if (sender.id !== chrome.runtime.id) {
            return false;
        }

        enqueue(async () => {
            // Reconcile any expired session before processing
            // another user action.
            await reconcileState();

            switch (message.action) {
                case ACTIONS.START:
                    return await startSession(message.payload);

                case ACTIONS.STOP:
                    return await finishSession(STATUS.STOPPED);

                case ACTIONS.GET_STATE:
                    return await getState();

                case ACTIONS.SAVE_SETTINGS:
                    return await updateSettings(message.payload);

                default:
                    throw new Error("Unknown action.");
            }
        })
            .then(data => {
                sendResponse({
                    success: true,
                    data
                });
            })
            .catch(error => {
                sendResponse({
                    success: false,
                    error: error.message
                });
            });

        // Keep the message channel open for the async response.
        return true;
    }
);

chrome.alarms.onAlarm.addListener(alarm => {
    if (
        alarm.name === ALARMS.END ||
        alarm.name === ALARMS.BADGE
    ) {
        void enqueue(reconcileState);
    }
});

chrome.runtime.onInstalled.addListener(() => {
    void enqueue(reconcileState);
});

chrome.runtime.onStartup.addListener(() => {
    void enqueue(reconcileState);
});

// Also recover whenever the service worker is restarted.
void enqueue(reconcileState);