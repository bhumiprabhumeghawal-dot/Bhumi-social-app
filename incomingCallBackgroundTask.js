import { AppState, Platform } from "react-native";
import * as TaskManager from "expo-task-manager";
import * as Notifications from "expo-notifications";

const TASK_NAME = "BHUMI_INCOMING_CALL_BACKGROUND";

function parseIncomingCallPayload(taskData) {
  if (!taskData || typeof taskData !== "object") return null;
  let payload = taskData;
  if (typeof taskData.data?.dataString === "string") {
    try { payload = JSON.parse(taskData.data.dataString); } catch (_) { return null; }
  } else if (taskData.notification?.request?.content?.data) {
    payload = taskData.notification.request.content.data;
  }
  if (payload?.data && typeof payload.data === "object") payload = payload.data;
  if (payload?.type !== "incoming_call_headless" && payload?.type !== "incoming_call") return null;
  if (!payload.callId || !payload.caller) return null;
  return payload;
}

if (Platform.OS === "android" && !TaskManager.isTaskDefined(TASK_NAME)) {
  TaskManager.defineTask(TASK_NAME, async ({ data, error }) => {
    if (error || AppState.currentState === "active") return;
    const payload = parseIncomingCallPayload(data);
    if (!payload) return;
    const caller = String(payload.caller).replace(/^@/, "").slice(0, 80) || "Bhumi Social";
    const isVideo = String(payload.callType || "").toLowerCase() === "video";
    try {
      // Background calls use a normal app notification, not Android Telecom PhoneAccount.
      await Notifications.scheduleNotificationAsync({
        content: {
          title: isVideo ? "Incoming video call" : "Incoming voice call",
          body: caller + " is calling you on Bhumi Social AI",
          sound: "default",
          data: { type: "incoming_call", callId: String(payload.callId), caller, callType: isVideo ? "video" : "voice" },
        },
        trigger: null,
      });
    } catch (notificationError) {
      console.warn("Background incoming-call notification failed:", notificationError?.message || notificationError);
    }
  });
  Notifications.registerTaskAsync(TASK_NAME).catch((error) => {
    console.warn("Background call task registration failed:", error?.message || error);
  });
}
