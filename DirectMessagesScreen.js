import React from "react";
import { getResponsiveLayout } from "./responsiveLayout";
import {
  ActivityIndicator, Alert, FlatList, Image, KeyboardAvoidingView, Modal, ScrollView,
  Platform, SafeAreaView, Text, TextInput, TouchableOpacity, View, Linking,
  Keyboard, useWindowDimensions,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import { VideoView, useVideoPlayer } from "expo-video";
import * as FileSystem from "expo-file-system/legacy";
import { useAudioPlayer, useAudioPlayerStatus, useAudioRecorder, RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync } from "expo-audio";
import VoiceVideoCallControls from "./VoiceVideoCallControls";
import {
  loadMessageConversations, loadDirectMessages, loadUserNotes, saveUserNote, sendDirectMessage, toggleDirectMessageLike, searchUsers, uploadChatAttachment, getChatPresence,
  blockAccount, loadBlockedAccounts, loadFeedUserLists, addFeedUserList, removeFeedUserList,
} from "./api";

const API_ORIGIN = "https://bhumi-social-app-1.onrender.com";
const avatarUri = (value) => {
  if (!value) return null;
  const uri = String(value);
  return uri.startsWith("http") ? uri : API_ORIGIN + (uri.startsWith("/") ? "" : "/") + uri;
};
const getUsername = (item) => String(item?.username || item?.peerUsername || item?.otherUsername || "").trim();
const getMessageText = (item) => String(item?.text ?? item?.message ?? item?.body ?? "");
const getSender = (item) => String(item?.sender || item?.senderUsername || item?.sender_username || item?.fromUsername || item?.from_username || item?.username || "").trim().replace(/^@/, "").toLowerCase();

function mergePolledMessages(previous, incoming) {
  if (!Array.isArray(incoming) || incoming.length === 0) return previous;
  const keyOf = (item) => String(item?.id || item?.messageId || item?.message_id || "");
  const oldById = new Map((previous || []).map((item) => [keyOf(item), item]).filter(([key]) => key));
  const seen = new Set();
  const merged = incoming.map((item) => {
    const key = keyOf(item);
    if (key) seen.add(key);
    const old = key ? oldById.get(key) : null;
    if (!old) return item;
    const next = { ...old, ...item };
    const oldMediaUrl = old.attachmentUrl || old.attachment_url || old.imageUrl || old.image_url;
    const newMediaUrl = item.attachmentUrl || item.attachment_url || item.imageUrl || item.image_url;
    if (!newMediaUrl) {
      next.attachmentUrl = oldMediaUrl;
      next.attachmentType = item.attachmentType || item.attachment_type || old.attachmentType || old.attachment_type;
      next.attachmentName = item.attachmentName || item.attachment_name || old.attachmentName || old.attachment_name;
    } else if (oldMediaUrl && newMediaUrl) {
      // The API signs private chat-media URLs with a fresh 15-minute expiry
      // on every poll. Treat URLs for the same file as identical and retain
      // the current URL while it is still safely valid, otherwise the native
      // Image source changes every 3 seconds and the photo visibly blinks.
      const resourceKey = (value) => String(value).split("#")[0].split("?")[0];
      const oldExpiry = Number((String(oldMediaUrl).match(/[?&]e=(\d+)/) || [])[1] || 0);
      const stillValid = !oldExpiry || oldExpiry > Math.floor(Date.now() / 1000) + 60;
      if (resourceKey(oldMediaUrl) === resourceKey(newMediaUrl) && stillValid) {
        if (old.attachmentUrl || old.attachment_url) {
          next.attachmentUrl = old.attachmentUrl || old.attachment_url;
        }
        if (old.imageUrl || old.image_url) {
          next.imageUrl = old.imageUrl || old.image_url;
        }
      }
    }
    return next;
  });
  for (const old of previous || []) {
    const key = keyOf(old);
    if (key && !seen.has(key)) merged.push(old);
  }
  if (merged.length === (previous || []).length &&
      merged.every((item, index) => JSON.stringify(item) === JSON.stringify(previous[index]))) return previous;
  return merged;
}

function formatMessageAge(value) {
  const stamp = new Date(value || 0).getTime();
  if (!Number.isFinite(stamp) || stamp <= 0) return "";
  const seconds = Math.max(0, Math.floor((Date.now() - stamp) / 1000));
  if (seconds < 60) return "Just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return minutes + " min ago";
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours + " hr ago";
  const days = Math.floor(hours / 24);
  if (days < 7) return days + " days ago";
  return new Date(stamp).toLocaleDateString();
}


function VoiceMessageAttachment({ uri, token, name, color, mutedColor, onError }) {
  const player = useAudioPlayer({ uri, headers: token ? { Authorization: `Bearer ${token}` } : undefined });
  const status = useAudioPlayerStatus(player);
  const playing = !!status?.playing;
  const currentTime = Math.max(0, Number(status?.currentTime) || 0);
  const duration = Math.max(0, Number(status?.duration) || 0);
  const formatTime = (seconds) => {
    const value = Math.floor(Number(seconds) || 0);
    return String(Math.floor(value / 60)) + ":" + String(value % 60).padStart(2, "0");
  };

  React.useEffect(() => {
    setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    return () => { try { player.pause(); } catch (_) {} };
  }, [player]);

  const togglePlayback = async () => {
    try {
      if (playing) player.pause();
      else {
        if (duration > 0 && currentTime >= duration - 0.25) await player.seekTo(0);
        player.play();
      }
    } catch (error) {
      onError?.(error?.message || "Voice message play nahi ho saka.");
    }
  };

  return (
    <TouchableOpacity onPress={togglePlayback} accessibilityRole="button"
      accessibilityLabel={playing ? "Pause voice message" : "Play voice message"}
      style={{ minWidth: 164, maxWidth: 230, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 5 }}>
      <Ionicons name={playing ? "pause-circle" : "play-circle"} size={34} color={color} />
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ color, fontSize: 13, fontWeight: "700" }}>{name || "Voice message"}</Text>
        <View style={{ height: 3, borderRadius: 2, backgroundColor: mutedColor, marginTop: 6, overflow: "hidden" }}>
          <View style={{ height: 3, width: duration > 0 ? Math.min(100, (currentTime / duration) * 100) + "%" : "0%", backgroundColor: color }} />
        </View>
        <Text style={{ color: mutedColor, fontSize: 10, marginTop: 3 }}>{formatTime(currentTime)} / {formatTime(duration)}</Text>
      </View>
    </TouchableOpacity>
  );
}


const ChatImageAttachment = React.memo(function ChatImageAttachment({ uri, token, onPreview, onLoadError }) {
  return (
    <TouchableOpacity activeOpacity={0.9} onPress={() => onPreview(uri)} style={{ marginBottom: 0 }}>
      <Image
        source={{ uri, headers: token ? { Authorization: `Bearer ${token}` } : undefined }}
        style={{ width: 176, maxWidth: "100%", height: 176, backgroundColor: "transparent" }}
        resizeMode="contain"
        fadeDuration={0}
        onError={onLoadError}
      />
    </TouchableOpacity>
  );
}, (previous, next) => previous.uri === next.uri && previous.token === next.token);

function ChatVideoAttachment({ uri, token, onError }) {
  const player = useVideoPlayer({ uri, headers: token ? { Authorization: `Bearer ${token}` } : undefined }, (instance) => {
    instance.loop = false;
  });
  return (
    <View style={{ width: 176, maxWidth: "100%", height: 176, overflow: "hidden", backgroundColor: "transparent", marginBottom: 5 }}>
      <VideoView
        player={player}
        style={{ width: "100%", height: "100%" }}
        nativeControls
        contentFit="contain"
      />
    </View>
  );
}

export default function DirectMessagesScreen({
  visible, onClose, authSession, ownAvatarUrl, storyGroups = [], onOpenStoryGroup, initialUsername = "", onSelectedChatUserChange, onOpenProfile, onNavigateTab, lightAppearance = false,
}) {
  const C = lightAppearance ? {
    bg: "#FFFFFF", panel: "#FFFFFF", field: "#F2F2F2", line: "#DBDBDB",
    text: "#111111", muted: "#737373", blue: "#0095F6", mine: "#0095F6",
    other: "#F0E8F2", danger: "#D93025",
  } : {
    bg: "#000000", panel: "#121212", field: "#1C1C1E", line: "#303030",
    text: "#F5F5F5", muted: "#A8A8A8", blue: "#A8A8A8", mine: "#8A2BE2",
    other: "#25202A", danger: "#FF6B6B",
  };
  const { width: windowWidth, height: windowHeight, fontScale } = useWindowDimensions();
  const responsive = getResponsiveLayout(windowWidth, windowHeight, fontScale, Platform.OS);
  const compactScreen = responsive.compact;
  const shortScreen = responsive.short;
  const narrowScreen = responsive.narrow;
  const horizontalInset = responsive.sideInset;
  const rowAvatarSize = narrowScreen ? 46 : compactScreen ? 50 : responsive.tablet ? 60 : 56;
  const [avatarImageErrors, setAvatarImageErrors] = React.useState({});
  const storyAvatarSize = narrowScreen ? 48 : compactScreen ? 50 : responsive.tablet ? 58 : 54;
  const storyRowGap = narrowScreen ? 9 : compactScreen ? 12 : responsive.tablet ? 20 : 17;
  const composerIconSize = narrowScreen ? 20 : compactScreen ? 21 : 23;
  const textScale = responsive.textScale;
  const [conversations, setConversations] = React.useState([]);
  const [presenceByUser, setPresenceByUser] = React.useState({});
  const [friendsNotes, setFriendsNotes] = React.useState([]);
  const [ownNote, setOwnNote] = React.useState(null);
  const [noteComposerOpen, setNoteComposerOpen] = React.useState(false);
  const [noteViewer, setNoteViewer] = React.useState(null);
  const [noteText, setNoteText] = React.useState("");
  const [songUrl, setSongUrl] = React.useState("");
  const [songTitle, setSongTitle] = React.useState("");
  const [noteSaving, setNoteSaving] = React.useState(false);
  const [peer, setPeer] = React.useState("");
  const [messages, setMessages] = React.useState([]);
  const [draft, setDraft] = React.useState("");
  const [query, setQuery] = React.useState("");
  const [people, setPeople] = React.useState([]);
  const [busy, setBusy] = React.useState(false);
  const [sending, setSending] = React.useState(false);
  const [attachment, setAttachment] = React.useState(null);
  const [isVoiceRecording, setIsVoiceRecording] = React.useState(false);
  const [voicePreviewUri, setVoicePreviewUri] = React.useState(null);
  const voiceRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const voiceRecordingRef = React.useRef(false);
  const voiceRecordingPeerRef = React.useRef("");
  const [error, setError] = React.useState("");
  const [photoPreviewUri, setPhotoPreviewUri] = React.useState("");
  const [profileInfoOpen, setProfileInfoOpen] = React.useState(false);
  const [peerMuted, setPeerMuted] = React.useState(false);
  const [peerBlocked, setPeerBlocked] = React.useState(false);
  const [profileActionBusy, setProfileActionBusy] = React.useState(false);
  const [emojiPickerOpen, setEmojiPickerOpen] = React.useState(false);
  const [inboxTab, setInboxTab] = React.useState("All");
  const [filterOpen, setFilterOpen] = React.useState(false);
  const listRef = React.useRef(null);
  const searchInputRef = React.useRef(null);
  const peerRef = React.useRef("");
  const requestRef = React.useRef(0);

  const refreshInbox = React.useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const [rows, notes] = await Promise.all([
        loadMessageConversations(),
        loadUserNotes().catch(() => ({ friendsNotes: [] })),
      ]);
      setConversations((previous) => {
        const incoming = Array.isArray(rows) ? rows : [];
        // A transient empty response must not blank an already hydrated inbox.
        return incoming.length === 0 && previous.length > 0 ? previous : incoming;
      });
      setFriendsNotes(Array.isArray(notes?.friendsNotes) ? notes.friendsNotes : []);
      setOwnNote(notes?.ownNote || null);
    } catch (e) {
      setError(e?.message || "Inbox load nahi hua.");
    } finally {
      setBusy(false);
    }
  }, []);

  const openChat = React.useCallback(async (username) => {
    const target = String(username || "").trim().replace(/^@/, "");
    if (!target) return;
    const requestId = ++requestRef.current;
    const sameConversation = peerRef.current.toLowerCase() === target.toLowerCase();
    peerRef.current = target;
    setPeer(target);
    onSelectedChatUserChange?.(target);
    // Keep the current thread visible while it refreshes. A transient empty
    // response must not make previously loaded/sent messages disappear.
    if (!sameConversation) setMessages([]);
    setDraft("");
    setAttachment(null);
    setError("");
    setBusy(true);
    try {
      const rows = await loadDirectMessages(target, { force: true });
      if (requestRef.current === requestId && peerRef.current.toLowerCase() === target.toLowerCase()) {
        setMessages((previous) => {
          const incoming = Array.isArray(rows) ? rows : [];
          if (incoming.length === 0 && previous.length > 0) return previous;
          return mergePolledMessages(previous, incoming);
        });
      }
    } catch (e) {
      if (requestRef.current === requestId) setError(e?.message || "Messages load nahi hue.");
    } finally {
      if (requestRef.current === requestId) setBusy(false);
    }
  }, [onSelectedChatUserChange]);

  React.useEffect(() => {
    if (!visible) {
      requestRef.current += 1;
      peerRef.current = "";
      setPeer("");
      setMessages([]);
      setDraft("");
      setAttachment(null);
      setQuery("");
      setPeople([]);
      setInboxTab("All");
      setFilterOpen(false);
      setProfileInfoOpen(false);
      setEmojiPickerOpen(false);
      setError("");
      return;
    }
    // Always hydrate the inbox, even when this screen opens directly
    // into a chat from a notification/profile deep link. Returning from that
    // chat must never leave the conversation list empty.
    refreshInbox();
    const requested = String(initialUsername || "").trim();
    if (requested && requested.toLowerCase() !== peerRef.current.toLowerCase()) {
      openChat(requested);
    }
  }, [visible, initialUsername, openChat, refreshInbox]);
  
  // Keep every followed user's active note fresh while the inbox is open.
  React.useEffect(() => {
    if (!visible || peer) return;
    let live = true;
    const refreshNotes = async () => {
      try {
        const notes = await loadUserNotes();
        if (!live) return;
        setFriendsNotes(Array.isArray(notes?.friendsNotes) ? notes.friendsNotes : []);
        setOwnNote(notes?.ownNote || null);
      } catch (_) {
        // Preserve the last loaded notes during temporary network failures.
      }
    };
    const timer = setInterval(refreshNotes, 15000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [visible, peer]);


  // Poll online state for visible inbox/search users and the open conversation.
  React.useEffect(() => {
    if (!visible) return;
    let live = true;
    const refreshPresence = async () => {
      const names = [...new Set([
        ...conversations.map(getUsername),
        ...people.map(getUsername),
        ...friendsNotes.map((item) => String(item?.username || "").trim()),
        peer,
      ].filter((name) => name && name.toLowerCase() !== String(authSession?.username || "").toLowerCase()))];
      const results = await Promise.all(names.map(async (name) => {
        try { return [name.toLowerCase(), await getChatPresence(name)]; }
        catch (_) { return [name.toLowerCase(), null]; }
      }));
      if (!live) return;
      setPresenceByUser((previous) => {
        const next = { ...previous };
        for (const [name, status] of results) {
          if (status) next[name] = status;
        }
        return next;
      });
    };
    refreshPresence();
    const timer = setInterval(refreshPresence, 15000);
    return () => { live = false; clearInterval(timer); };
  }, [visible, conversations, people, friendsNotes, peer, authSession?.username]);

  // Refresh the open thread so remote read receipts become visible without reopening the chat.
  React.useEffect(() => {
    if (!visible || !peer) return;
    let live = true;
    const target = peer;
    const refreshMessages = async () => {
      try {
        const rows = await loadDirectMessages(target);
        if (live && peerRef.current.toLowerCase() === target.toLowerCase()) {
          setMessages((previous) => mergePolledMessages(previous, Array.isArray(rows) ? rows : []));
        }
      } catch (_) {
        // Keep the current conversation visible during a temporary network failure.
      }
    };
    const timer = setInterval(refreshMessages, 3000);
    return () => { live = false; clearInterval(timer); };
  }, [visible, peer]);

  React.useEffect(() => {
    if (!visible || peer || query.trim().length < 2) {
      setPeople([]);
      return;
    }
    let live = true;
    const timer = setTimeout(async () => {
      try {
        const result = await searchUsers(query.trim());
        if (live) setPeople(Array.isArray(result) ? result : []);
      } catch (e) {
        if (live) setError(e?.message || "Search failed.");
      }
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [visible, peer, query]);

  const toggleMessageLike = async (item) => {
    const messageId = item?.id || item?.messageId || item?.message_id;
    if (!messageId || !peer) return;
    try {
      const result = await toggleDirectMessageLike(peer, messageId);
      setMessages((previous) => previous.map((message) =>
        String(message.id || message.messageId || message.message_id) === String(messageId)
          ? { ...message, likedByMe: !!result.liked, likeCount: Number(result.likeCount) || 0 }
          : message
      ));
    } catch (e) {
      setError(e?.message || "Message like nahi hua.");
    }
  };

  const send = async () => {
    const text = draft.trim();
    if ((!text && !attachment) || !peer || sending) return;
    setSending(true);
    setError("");
    try {
      // Keep the picked file local until the user presses Send. Upload and
      // create the DM in one send flow so a selected attachment cannot be
      // mistaken for a message that has already been delivered.
      const uploaded = attachment?.uri
        ? await uploadChatAttachment(attachment)
        : attachment;
      const sent = await sendDirectMessage(peer, text, uploaded);
      if (!sent?.id && !sent?.messageId) throw new Error("Server ne message confirm nahi kiya. Dobara try karein.");
      if (sent) setMessages((old) => [...old, sent]);
      setDraft("");
      setAttachment(null);
      Keyboard.dismiss();
      requestAnimationFrame(() => listRef.current?.scrollToEnd?.({ animated: true }));
    } catch (e) {
      setError(e?.message || "Message send nahi hua.");
    } finally {
      setSending(false);
    }
  };


  const startVoiceRecording = async () => {
    // Use a ref as the immediate lock: state updates are asynchronous, so a
    // fast double tap must not prepare two recordings on the same recorder.
    if (voiceRecordingRef.current || sending || !peer) return;
    setError("");
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        setError("Voice message record karne ke liye Microphone permission allow karein.");
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await voiceRecorder.prepareToRecordAsync();
      voiceRecorder.record();
      voiceRecordingPeerRef.current = peer;
      voiceRecordingRef.current = true;
      setIsVoiceRecording(true);
    } catch (e) {
      voiceRecordingRef.current = false;
      voiceRecordingPeerRef.current = "";
      setIsVoiceRecording(false);
      setError(e?.message || "Voice recording shuru nahi ho saki.");
      await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
    }
  };

  const stopAndPreviewVoiceRecording = async () => {
    if (!voiceRecordingRef.current || sending) return;
    voiceRecordingRef.current = false;
    voiceRecordingPeerRef.current = "";
    setIsVoiceRecording(false);
    setError("");
    try {
      await voiceRecorder.stop();
      const recordedUri = voiceRecorder.uri;
      if (!recordedUri) throw new Error("Recorded voice file nahi mila.");
      const previewUri = `${FileSystem.cacheDirectory}bhumi-voice-preview-${Date.now()}.m4a`;
      await FileSystem.copyAsync({ from: recordedUri, to: previewUri });
      setVoicePreviewUri((old) => {
        if (old) FileSystem.deleteAsync(old, { idempotent: true }).catch(() => {});
        return previewUri;
      });
    } catch (e) {
      setError(e?.message || "Recording preview taiyar nahi ho saka.");
    } finally {
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    }
  };

  const discardVoicePreview = async () => {
    const oldUri = voicePreviewUri;
    setVoicePreviewUri(null);
    if (oldUri) await FileSystem.deleteAsync(oldUri, { idempotent: true }).catch(() => {});
  };

  const sendVoicePreview = async () => {
    if (!voicePreviewUri || !peer || sending) return;
    const recipient = peer;
    setSending(true);
    setError("");
    let uploadUri = null;
    try {
      uploadUri = `${FileSystem.cacheDirectory}bhumi-voice-send-${Date.now()}.m4a`;
      await FileSystem.copyAsync({ from: voicePreviewUri, to: uploadUri });
      const uploaded = await uploadChatAttachment({
        uri: uploadUri,
        name: "Voice message.m4a",
        mimeType: "audio/mp4",
        type: "audio/mp4",
      });
      if (uploaded?.attachmentType !== "audio") {
        throw new Error("Voice recording audio ke roop mein upload nahi hui. Dobara record karein.");
      }
      const sent = await sendDirectMessage(recipient, "", uploaded);
      if (sent && String(recipient).toLowerCase() === String(peerRef.current || peer).toLowerCase()) {
        setMessages((old) => [...old, sent]);
      }
      await discardVoicePreview();
      Keyboard.dismiss();
      requestAnimationFrame(() => listRef.current?.scrollToEnd?.({ animated: true }));
    } catch (e) {
      setError(e?.message || "Voice message send nahi hua.");
    } finally {
      if (uploadUri) await FileSystem.deleteAsync(uploadUri, { idempotent: true }).catch(() => {});
      setSending(false);
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    }
  };

  const uploadPickedAsset = async (asset) => {
    if (!asset) return;
    // Instagram-style composer: selecting media only attaches a local draft.
    // The actual upload starts when Send is pressed.
    setError("");
    setAttachment(asset);
  };

  const pickPhoto = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setError("Gallery permission allow karein.");
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images", "videos"], allowsEditing: false, quality: 0.9,
      });
      if (!result.canceled && result.assets?.[0]) await uploadPickedAsset(result.assets[0]);
    } catch (e) {
      setError(e?.message || "Gallery open nahi hui.");
    }
  };

  const takePhoto = async () => {
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        setError("Camera permission allow karein.");
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ["images"], allowsEditing: false, quality: 0.9,
      });
      if (!result.canceled && result.assets?.[0]) await uploadPickedAsset(result.assets[0]);
    } catch (e) {
      setError(e?.message || "Camera open nahi hua.");
    }
  };

  const pickAttachment = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true, multiple: false,
      });
      if (result.canceled || !result.assets?.[0]) return;
      uploadPickedAsset(result.assets[0]);
    } catch (e) {
      setError(e?.message || "Attachment select nahi hua.");
    }
  };

  React.useEffect(() => {
    if (!profileInfoOpen || !peer) return;
    let live = true;
    Promise.all([loadFeedUserLists(), loadBlockedAccounts()])
      .then(([lists, blocked]) => {
        if (!live) return;
        const key = String(peer).toLowerCase();
        setPeerMuted((lists?.muted || []).some((name) => String(name).toLowerCase() === key));
        setPeerBlocked((blocked || []).some((item) => String(typeof item === "string" ? item : item?.username || "").toLowerCase() === key));
      })
      .catch((e) => { if (live) setError(e?.message || "Profile actions could not be loaded."); });
    return () => { live = false; };
  }, [profileInfoOpen, peer]);

  const togglePeerMute = async () => {
    if (!peer || profileActionBusy) return;
    setProfileActionBusy(true);
    setError("");
    try {
      if (peerMuted) await removeFeedUserList("muted", peer);
      else await addFeedUserList("muted", peer);
      setPeerMuted(!peerMuted);
    } catch (e) {
      setError(e?.message || "Mute setting could not be updated.");
    } finally {
      setProfileActionBusy(false);
    }
  };

  const confirmBlockPeer = () => {
    if (!peer || profileActionBusy) return;
    const target = peer;
    Alert.alert(
      "Block @" + target + "?",
      "They won't be able to contact you or interact with your content.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Block", style: "destructive", onPress: async () => {
          setProfileActionBusy(true);
          setError("");
          try {
            await blockAccount(target);
            setPeerBlocked(true);
            setProfileInfoOpen(false);
          } catch (e) {
            setError(e?.message || "Account could not be blocked.");
          } finally {
            setProfileActionBusy(false);
          }
        } },
      ],
    );
  };

  const closeChat = () => {
    requestRef.current += 1;
    peerRef.current = "";
    setPeer("");
    onSelectedChatUserChange?.("");
    setMessages([]);
    setDraft("");
    setAttachment(null);
    setEmojiPickerOpen(false);
    setError("");
    Keyboard.dismiss();
    refreshInbox();
  };

  const closeScreen = () => {
    Keyboard.dismiss();
    onClose?.();
  };

  const openFullProfile = (username) => {
    const target = String(username || "").trim().replace(/^@/, "");
    if (!target) return;
    Keyboard.dismiss();
    onClose?.();
    onOpenProfile?.(target);
  };

  const avatar = (item, size = 50, onPress = null) => {
    const uri = avatarUri(item?.avatarUrl || item?.profilePicture || item?.avatar);
    const username = String(item?.username || item?.peerUsername || item?.otherUsername || "").trim();
    const usernameKey = username.toLowerCase();
    const letter = String(item?.displayName || item?.username || peer || "?").slice(0, 1).toUpperCase();
    const online = Boolean(presenceByUser[usernameKey]?.isOnline);
    const avatarErrorKey = `${usernameKey}:${uri || "none"}`;
    const content = (
      <View style={{ width: size, height: size, position: "relative" }}>
        {uri && !avatarImageErrors[avatarErrorKey] ? (
          <Image source={{ uri }} onError={() => setAvatarImageErrors((prev) => ({ ...prev, [avatarErrorKey]: true }))} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: C.field }} />
        ) : (
          <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: "#E5E5E5", alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: C.text, fontWeight: "800", fontSize: size * 0.38 }}>{letter}</Text>
          </View>
        )}
        {online ? <View style={{ position: "absolute", right: 1, bottom: 1, width: 8, height: 8, borderRadius: 4, backgroundColor: "#22C55E", borderWidth: 1.5, borderColor: C.bg }} /> : null}
      </View>
    );
    return onPress && username ? (
      <TouchableOpacity onPress={onPress} accessibilityRole="button" accessibilityLabel={`Open profile for ${username}`} activeOpacity={0.75}>
        {content}
      </TouchableOpacity>
    ) : content;
  };

  const peerDetails = conversations.find((x) => getUsername(x).toLowerCase() === peer.toLowerCase());

  return (
    <Modal
      visible={!!visible}
      animationType="slide"
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={() => peer ? closeChat() : closeScreen()}
    >
      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: C.bg }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={0}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
          <View style={{ minHeight: shortScreen ? 94 : 98, paddingTop: 40, paddingHorizontal: horizontalInset, flexDirection: "row", alignItems: "center", borderBottomWidth: 0.5, borderBottomColor: C.line }}>
            <TouchableOpacity
              onPress={() => peer ? closeChat() : closeScreen()}
              accessibilityRole="button"
              accessibilityLabel={peer ? "Back to messages" : "Close messages"}
              style={{ width: 34, height: 48, justifyContent: "center" }}
            >
              <Ionicons name={peer ? "arrow-back" : "close"} size={25} color={C.text} />
            </TouchableOpacity>
            {peer ? (
              <>
                <TouchableOpacity onPress={() => openFullProfile(peer)} onLongPress={() => setProfileInfoOpen(true)} style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: compactScreen ? 7 : 10 }}>
                  {avatar(peerDetails, 38)}
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={{ color: C.text, fontSize: 15, fontWeight: "800" }}>{peerDetails?.displayName || peer}</Text>
                    <Text numberOfLines={1} style={{ color: C.muted, fontSize: 11 }}>@{peer}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={15} color={C.muted} />
                </TouchableOpacity>
                <View style={{ flexDirection: "row", alignItems: "center", gap: compactScreen ? 9 : 15, paddingLeft: 5 }}>
                  <VoiceVideoCallControls
                    username={peer}
                    currentUsername={authSession?.username || ""}
                    enableIncoming={false}
                    enableOutgoing={true}
                    showButtons={true}
                    iconColor={C.text}
                    lightAppearance={lightAppearance}
                    onCallStarted={async (callInfo) => {
                      const activityText = callInfo.type === "video" ? "📹 Video call started" : "📞 Voice call started";
                      try {
                        const activity = await sendDirectMessage(peer, activityText);
                        if (activity) setMessages((oldMessages) => [...oldMessages, activity]);
                      } catch (logError) {
                        console.warn("Call activity could not be added to DM:", logError?.message || logError);
                      }
                    }}
                  />
                  <TouchableOpacity onPress={() => setProfileInfoOpen(true)} accessibilityRole="button" accessibilityLabel="Conversation information">
                    <Ionicons name="pricetag-outline" size={24} color={C.text} />
                  </TouchableOpacity>
                </View>
              </>
            ) : (
              <>
                <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Text numberOfLines={1} style={{ color: C.text, fontSize: 20, fontWeight: "800", letterSpacing: -0.4 }}>{authSession?.username || "Messages"}</Text>
                  <Ionicons name="chevron-down" size={17} color={C.text} />
                </View>
                <TouchableOpacity onPress={() => {
                  setQuery("");
                  setPeople([]);
                  requestAnimationFrame(() => searchInputRef.current?.focus?.());
                }} style={{ width: 42, height: 46, alignItems: "center", justifyContent: "center" }} accessibilityRole="button" accessibilityLabel="New message">
                  <Ionicons name="create-outline" size={27} color={C.text} />
                </TouchableOpacity>
              </>
            )}
          </View>

          {!peer ? (
            <View style={{ flex: 1, minHeight: 0 }}>
              <View style={{ marginHorizontal: horizontalInset, marginTop: query.trim() ? 13 : 0, marginBottom: 5 }}>
                <View style={{ width: "100%", height: 42, borderRadius: 11, backgroundColor: C.field, flexDirection: "row", alignItems: "center", paddingHorizontal: 12 }}>
                  <Ionicons name="search" size={18} color={C.muted} />
                  <TextInput
                    ref={searchInputRef}
                    value={query}
                    onChangeText={setQuery}
                    placeholder="Search"
                    placeholderTextColor={C.muted}
                    autoCapitalize="none"
                    returnKeyType="search"
                    style={{ flex: 1, color: C.text, paddingHorizontal: 9, height: 40 }}
                  />
                  {!!query && <TouchableOpacity onPress={() => setQuery("")}><Ionicons name="close-circle" size={19} color={C.muted} /></TouchableOpacity>}
                </View>
              </View>
              {!query.trim() ? (
                <>

                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ minHeight: storyAvatarSize + 48, maxHeight: storyAvatarSize + 62, flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: horizontalInset, paddingTop: 3, paddingBottom: 5, gap: storyRowGap, alignItems: "flex-end" }}>
                    {storyGroups.filter((group) => {
                      const latest = (group.items || []).reduce((value, item) => {
                        const stamp = new Date(item.createdAt || 0).getTime();
                        return Number.isFinite(stamp) ? Math.max(value, stamp) : value;
                      }, 0);
                      return latest > 0 && Date.now() - latest >= 0 && Date.now() - latest < 24 * 60 * 60 * 1000;
                    }).sort((a, b) => Number(!!b.own) - Number(!!a.own)).map((group) => (
                      <TouchableOpacity key={"status-" + String(group.key || group.name)} onPress={() => onOpenStoryGroup?.(group.items)} activeOpacity={0.8} style={{ width: storyAvatarSize + 24, alignItems: "center" }}>
                        <View style={{ width: storyAvatarSize + 6, height: storyAvatarSize + 6, borderRadius: (storyAvatarSize + 6) / 2, borderWidth: 2.5, borderColor: "#E1306C", alignItems: "center", justifyContent: "center" }}>
                          <View style={{ width: storyAvatarSize - 1, height: storyAvatarSize - 1, borderRadius: (storyAvatarSize - 1) / 2, overflow: "hidden", backgroundColor: C.field }}>
                            {group.items?.[0]?.avatarUrl ? <Image source={{ uri: avatarUri(group.items[0].avatarUrl) }} style={{ width: "100%", height: "100%" }} resizeMode="cover" /> : <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><Text style={{ color: C.text, fontWeight: "800" }}>{String(group.name || "U").replace(/^@/, "").charAt(0).toUpperCase()}</Text></View>}
                          </View>
                        </View>
                        <Text numberOfLines={1} style={{ color: C.text, fontSize: 10, marginTop: 3, maxWidth: storyAvatarSize + 24 }}>{group.own ? "Your story" : group.name}</Text>
                      </TouchableOpacity>
                    ))}
                    <TouchableOpacity onPress={() => { setNoteText(ownNote?.text || ""); setSongUrl(ownNote?.audioUrl || ""); setSongTitle(ownNote?.audioTitle || ""); setNoteComposerOpen(true); }} activeOpacity={0.8} style={{ width: storyAvatarSize + 24, alignItems: "center" }}>
                      {(ownNote?.text || ownNote?.audioTitle) ? (
                        <View style={{ maxWidth: storyAvatarSize + 30, minHeight: 27, borderRadius: 13, backgroundColor: C.field, paddingHorizontal: 8, paddingVertical: 5, marginBottom: 5, borderWidth: 0.5, borderColor: C.line }}>
                          <Text numberOfLines={2} style={{ color: C.text, fontSize: 10, textAlign: "center" }}>{ownNote.text || ("♫ " + ownNote.audioTitle)}</Text>
                        </View>
                      ) : (
                        <View style={{ backgroundColor: C.field, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 5, marginBottom: 5 }}>
                          <Text style={{ color: C.muted, fontSize: 10 }}>Write a note…</Text>
                        </View>
                      )}
                      <View style={{ width: storyAvatarSize, height: storyAvatarSize, borderRadius: storyAvatarSize / 2, borderWidth: 1, borderColor: C.line, alignItems: "center", justifyContent: "center" }}>
                        {avatar({ username: authSession?.username || "You", avatarUrl: ownAvatarUrl }, storyAvatarSize)}
                        <View style={{ position: "absolute", right: -1, bottom: -1, width: 22, height: 22, borderRadius: 11, backgroundColor: C.blue, borderWidth: 2, borderColor: C.bg, alignItems: "center", justifyContent: "center" }}>
                          <Ionicons name="add" size={15} color="#FFFFFF" />
                        </View>
                      </View>
                      <Text numberOfLines={1} style={{ color: C.muted, fontSize: 10, marginTop: 2 }}>Your note</Text>
                    </TouchableOpacity>
                    {friendsNotes.map((note) => (
                      <TouchableOpacity key={String(note.username)} onPress={() => setNoteViewer(note)} activeOpacity={0.8} style={{ width: storyAvatarSize + 24, alignItems: "center" }}>
                        <View style={{ maxWidth: storyAvatarSize + 30, minHeight: 27, borderRadius: 13, backgroundColor: C.field, paddingHorizontal: 8, paddingVertical: 5, marginBottom: 5, borderWidth: 0.5, borderColor: C.line }}>
                          <Text numberOfLines={2} style={{ color: C.text, fontSize: 10, textAlign: "center" }}>{note.text || (note.audioTitle ? "♫ " + note.audioTitle : "")}</Text>
                        </View>
                        {avatar({ username: note.username, displayName: note.displayName, avatarUrl: note.avatarUrl }, storyAvatarSize)}
                        <Text numberOfLines={1} style={{ color: C.text, fontSize: 10, fontWeight: "600", marginTop: 2, maxWidth: storyAvatarSize + 24 }}>{note.displayName || note.username}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </>
              ) : null}

              {!query.trim() ? (
                <>
                  <View style={{ paddingHorizontal: horizontalInset, paddingTop: 0, paddingBottom: 1, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                    <Text style={{ color: C.text, fontSize: 16, fontWeight: "800" }}>Messages</Text>
                    <TouchableOpacity onPress={() => setInboxTab("Requests")} accessibilityRole="button" accessibilityLabel="Message requests">
                      <Text style={{ color: C.blue, fontSize: 13, fontWeight: "600" }}>Requests</Text>
                    </TouchableOpacity>
                  </View>
                  <View style={{ paddingHorizontal: horizontalInset, flexDirection: "row", alignItems: "stretch", borderBottomWidth: 0.5, borderBottomColor: C.line }}>
                    {["All", "Primary", "General"].map((tab) => (
                      <TouchableOpacity key={tab} onPress={() => setInboxTab(tab)} accessibilityRole="button" accessibilityLabel={tab + " messages"} style={{ flex: 1, minHeight: 30, alignItems: "center", justifyContent: "center", borderBottomWidth: inboxTab === tab ? 2 : 0, borderBottomColor: C.text }}>
                        <Text style={{ color: inboxTab === tab ? C.text : C.muted, fontSize: 13 * textScale, fontWeight: inboxTab === tab ? "800" : "600" }}>{tab}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </>
              ) : null}
              {query.trim().length >= 2 ? (
                <FlatList
                  data={people}
                  keyExtractor={(x, i) => String(x.username || i)}
                  ListHeaderComponent={() => {
                    const needle = query.trim().toLowerCase();
                    const matches = conversations.filter((item) => {
                      const searchable = [getUsername(item), item.displayName, item.lastMessage, item.last_message]
                        .filter(Boolean).join(" ").toLowerCase();
                      return searchable.includes(needle);
                    });
                    return matches.length ? (
                      <View>
                        <Text style={{ color: C.muted, fontSize: 12, fontWeight: "700", paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 }}>Chats</Text>
                        {matches.map((item, index) => (
                          <TouchableOpacity key={String(getUsername(item) || index)} onPress={() => openChat(getUsername(item))} style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 15, paddingVertical: 10, gap: 12 }}>
                            {avatar(item)}
                            <View style={{ flex: 1 }}>
                              <Text numberOfLines={1} style={{ color: C.text, fontWeight: "700" }}>{item.displayName || getUsername(item)}</Text>
                              <Text numberOfLines={1} style={{ color: C.muted, marginTop: 3 }}>{item.lastMessage || item.last_message || "Tap to chat"}</Text>
                            </View>
                            <Ionicons name="chatbubble-outline" size={21} color={C.blue} />
                          </TouchableOpacity>
                        ))}
                        <Text style={{ color: C.muted, fontSize: 12, fontWeight: "700", paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4 }}>People</Text>
                      </View>
                    ) : null;
                  }}
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={{ paddingBottom: 24 }}
                  renderItem={({ item }) => (
                    <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 15, paddingVertical: 12, gap: 12 }}>
                      {avatar(item, 50, () => openFullProfile(item.username))}
                      <TouchableOpacity onPress={() => openChat(item.username)} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 12 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: C.text, fontWeight: "700" }}>{item.displayName || item.username}</Text>
                        <Text style={{ color: C.muted, marginTop: 3 }}>@{item.username}</Text>
                      </View>
                      <Ionicons name="chatbubble-outline" size={21} color={C.blue} />
                      </TouchableOpacity>
                    </View>
                  )}
                  ListEmptyComponent={<View style={{ padding: 30, alignItems: "center" }}>{busy ? <ActivityIndicator color={C.blue} /> : <Text style={{ color: C.muted }}>{conversations.some((item) => [getUsername(item), item.displayName, item.lastMessage, item.last_message].filter(Boolean).join(" ").toLowerCase().includes(query.trim().toLowerCase())) ? "Aur koi user nahi mila." : "Koi chat ya user nahi mila."}</Text>}</View>}
                />
              ) : (
                <FlatList
                  data={inboxTab === "All"
                    ? conversations
                    : inboxTab === "Requests"
                      ? conversations.filter((x) => x.isRequest || x.is_request || x.requestStatus === "pending" || x.request_status === "pending" || x.requestStatus === "requested" || x.request_status === "requested")
                      : conversations.filter((x) => inboxTab === "Primary" ? ["", "primary"].includes(String(x.folder || x.category || x.inboxType || x.inbox_type || "primary").toLowerCase()) : String(x.folder || x.category || x.inboxType || x.inbox_type || "").toLowerCase() === inboxTab.toLowerCase())}
                  keyExtractor={(x, i) => String(getUsername(x) || i)}
                  refreshing={busy}
                  onRefresh={refreshInbox}
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={{ flexGrow: 1, paddingBottom: 24 }}
                  renderItem={({ item }) => (
                    <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: horizontalInset, paddingVertical: 8, gap: compactScreen ? 9 : 12, minHeight: compactScreen ? 66 : 72 }}>
                      {avatar(item, rowAvatarSize, () => openFullProfile(getUsername(item)))}
                      <TouchableOpacity onPress={() => openChat(getUsername(item))} activeOpacity={0.75} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: compactScreen ? 9 : 12 }}>
                        <View style={{ flex: 1, minHeight: 56, justifyContent: "center", borderBottomWidth: 0.5, borderBottomColor: C.line }}>
                          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                            <Text numberOfLines={1} style={{ flex: 1, color: C.text, fontWeight: Number(item.unreadCount || item.unread_count) > 0 ? "800" : "600", fontSize: 14 }}>{item.displayName || getUsername(item)}</Text>
                            <Text numberOfLines={1} style={{ color: C.muted, fontSize: 10 }}>{item.lastMessageAt || item.updatedAt || ""}</Text>
                          </View>
                          <Text numberOfLines={1} style={{ color: C.muted, marginTop: 5, fontSize: 12, fontWeight: Number(item.unreadCount || item.unread_count) > 0 ? "700" : "400" }}>{item.lastMessage || item.last_message || "Tap to chat"}</Text>
                        </View>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={async () => { await openChat(getUsername(item)); await takePhoto(); }} accessibilityRole="button" accessibilityLabel={"Send a camera photo to " + getUsername(item)} style={{ width: 38, height: 48, alignItems: "center", justifyContent: "center" }}>
                        <Ionicons name="camera-outline" size={25} color={C.text} />
                      </TouchableOpacity>
                      {Number(item.unreadCount || item.unread_count) > 0 ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.blue, marginLeft: 1 }} /> : null}
                    </View>
                  )}
                  ListEmptyComponent={<View style={{ flex: 1, padding: 34, alignItems: "center", justifyContent: "center" }}>{busy ? <ActivityIndicator color={C.blue} /> : <><Ionicons name={inboxTab === "Requests" ? "mail-open-outline" : "chatbubbles-outline"} size={42} color="#8E8E8E" /><Text style={{ color: C.muted, textAlign: "center", marginTop: 12 }}>{inboxTab === "Requests" ? "No message requests yet." : inboxTab === "Primary" ? "Abhi koi chat nahi hai. Search karke naya message shuru karein." : "Is tab mein abhi koi chat nahi hai."}</Text></>}</View>}
                />
              )}
            </View>
          ) : (
            <View style={{ flex: 1, minHeight: 0 }}>
              <FlatList
                ref={listRef}
                style={{ flex: 1 }}
                data={messages}
                keyExtractor={(m) => String(m.id || m.messageId || m.message_id)}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ paddingHorizontal: 14, paddingTop: 14, paddingBottom: 18, flexGrow: 1, justifyContent: "flex-end" }}
                onContentSizeChange={() => listRef.current?.scrollToEnd?.({ animated: false })}
                renderItem={({ item, index }) => {
                  const mine = getSender(item) === String(authSession?.username || "").toLowerCase();
                  const body = getMessageText(item);
                  // Cycle through a stable Instagram-inspired palette so every
                  // text bubble gets its own color without changing attachments.
                  const sentPalette = ["#2878E5", "#7546D8", "#E1306C", "#F77737", "#149B83", "#D49A16", "#D94F8A"];
                  const receivedPalette = lightAppearance
                    ? ["#E3F0FF", "#EEE7FF", "#FCE4EC", "#FFF0E3", "#DDF4EF", "#FFF4D6", "#F9E3EF"]
                    : ["#203B5C", "#382B59", "#51263D", "#59351F", "#1D4940", "#51401E", "#542B43"];
                  const bubbleColor = (mine ? sentPalette : receivedPalette)[index % 7];
                  const bubbleTextColor = mine || !lightAppearance ? "#FFFFFF" : "#28212B";
                  const bubbleTimeColor = mine || !lightAppearance ? "rgba(255,255,255,0.78)" : "rgba(40,33,43,0.58)";
                  const attachmentUrl = item.attachmentUrl || item.attachment_url || item.imageUrl || item.image_url;
                  const attachmentName = item.attachmentName || item.attachment_name || "Open attachment";
                  const attachmentType = item.attachmentType || item.attachment_type;
                  const messageAvatar = mine
                    ? { username: authSession?.username || "You", avatarUrl: ownAvatarUrl }
                    : { username: item.sender || peer, avatarUrl: item.senderAvatarUrl || item.sender_avatar_url || peerDetails?.avatarUrl };
                  return (
                    <View style={{ width: "100%", flexDirection: mine ? "row-reverse" : "row", alignItems: "flex-end", justifyContent: mine ? "flex-start" : "flex-start", gap: 7, marginVertical: 3 }}>
                      {avatar(messageAvatar, 27, () => openFullProfile(messageAvatar.username))}
                      <View style={{ maxWidth: "82%", minWidth: body || attachmentUrl ? 0 : 90, backgroundColor: body && !attachmentUrl ? bubbleColor : "transparent", borderTopLeftRadius: 19, borderTopRightRadius: 19, borderBottomLeftRadius: mine ? 19 : 5, borderBottomRightRadius: mine ? 5 : 19, paddingHorizontal: 14, paddingVertical: 9, borderWidth: body && !attachmentUrl ? 0.5 : 0, borderColor: body && !attachmentUrl && !mine ? (lightAppearance ? "#E5D7EB" : "#65445D") : "transparent" }}>
                      {attachmentUrl ? (
                        String(attachmentType).toLowerCase() === "image" ? (
                          <ChatImageAttachment
                            uri={avatarUri(attachmentUrl)}
                            token={authSession?.token}
                            onPreview={setPhotoPreviewUri}
                            onLoadError={() => setError("Photo load nahi hui. Internet connection check karein.")}
                          />
                        ) : String(attachmentType).toLowerCase() === "video" ? (
                          <ChatVideoAttachment uri={avatarUri(attachmentUrl)} token={authSession?.token} onError={(message) => setError(message)} />
                        ) : String(attachmentType).toLowerCase() === "audio" ? (
                          <VoiceMessageAttachment uri={avatarUri(attachmentUrl)} token={authSession?.token} name={attachmentName}
                            color={C.text} mutedColor={C.muted} onError={(message) => setError(message)} />
                        ) : (
                          <TouchableOpacity onPress={() => Linking.openURL(avatarUri(attachmentUrl)).catch(() => setError("File open nahi hui."))}
                            style={{ marginBottom: body ? 7 : 0, flexDirection: "row", alignItems: "center", gap: 7, paddingVertical: 6 }}>
                            <Ionicons name="document-text-outline" size={24} color={C.text} />
                            <View style={{ flex: 1 }}>
                              <Text numberOfLines={2} style={{ color: C.text, textDecorationLine: "underline", flexShrink: 1 }}>{attachmentName}</Text>
                              <Text style={{ color: C.muted, fontSize: 10 }}>Tap to open or download</Text>
                            </View>
                          </TouchableOpacity>
                        )
                      ) : null}
                      {!!body && <Text style={{ color: body && !attachmentUrl ? bubbleTextColor : C.text, fontSize: 15 * textScale, lineHeight: 21 * textScale }}>{body}</Text>}
                      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 7, marginTop: 4 }}>
                        <Text style={{ color: body && !attachmentUrl ? bubbleTimeColor : "#737373", fontSize: 9 }}>
                          {formatMessageAge(item.createdAt || item.created_at)}
                        </Text>
                        {mine && (item.readAt || item.read_at) ? (
                          <Text style={{ color: body && !attachmentUrl ? bubbleTimeColor : C.blue, fontSize: 9, fontWeight: "800" }}>Seen</Text>
                        ) : null}
                      </View>
                      </View>
                      <TouchableOpacity
                        onPress={() => toggleMessageLike(item)}
                        accessibilityRole="button"
                        accessibilityLabel={item.likedByMe ? "Unlike message" : "Like message"}
                        style={{ alignSelf: mine ? "flex-end" : "flex-start", flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 5, paddingVertical: 3 }}
                      >
                        <Ionicons name={item.likedByMe ? "heart" : "heart-outline"} size={16} color={item.likedByMe ? "#E1306C" : C.muted} />
                        {Number(item.likeCount) > 0 ? <Text style={{ color: C.muted, fontSize: 10 }}>{item.likeCount}</Text> : null}
                      </TouchableOpacity>
                    </View>
                  );
                }}
                ListEmptyComponent={<View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 25 }}>{busy ? <ActivityIndicator color={C.blue} /> : <><Ionicons name="chatbubble-ellipses-outline" size={38} color="#555" /><Text style={{ color: C.muted, marginTop: 10 }}>Yeh chat shuru karein.</Text></>}</View>}
              />

              <View style={{ flexShrink: 0, borderTopWidth: 0.5, borderTopColor: C.line, paddingHorizontal: compactScreen ? 7 : 10, paddingTop: 8, paddingBottom: Platform.OS === "android" ? 22 : 12, minHeight: 68, backgroundColor: C.bg, transform: [{ translateY: -15 }] }}>
                {emojiPickerOpen ? (
                  <View style={{ flexDirection: "row", justifyContent: "space-around", paddingVertical: 9, marginBottom: 7, borderRadius: 14, backgroundColor: C.panel }}>
                    {["😀","😂","🥰","😍","😭","🔥","❤️","👍"].map((emoji) => (
                      <TouchableOpacity key={emoji} onPress={() => setDraft((value) => value + emoji)} accessibilityRole="button" accessibilityLabel={"Add " + emoji}>
                        <Text style={{ fontSize: 24 }}>{emoji}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                ) : null}
                {voicePreviewUri ? (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: C.panel, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8, marginBottom: 7, borderWidth: 1, borderColor: C.line }}>
                    <VoiceMessageAttachment uri={voicePreviewUri} name="Recording preview" color={C.text} mutedColor={C.muted} onError={setError} />
                    <TouchableOpacity onPress={discardVoicePreview} disabled={sending} accessibilityRole="button" accessibilityLabel="Delete recording and record again" style={{ padding: 5 }}>
                      <Ionicons name="trash-outline" size={21} color={C.danger} />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={sendVoicePreview} disabled={sending} accessibilityRole="button" accessibilityLabel="Send voice recording" style={{ padding: 5 }}>
                      {sending ? <ActivityIndicator color={C.blue} /> : <Ionicons name="send" size={21} color={C.blue} />}
                    </TouchableOpacity>
                  </View>
                ) : null}
                {attachment ? (
                  <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: C.panel, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7, marginBottom: 7 }}>
                    {String(attachment.mimeType || attachment.type || "").startsWith("image") && attachment.uri ? (
                      <Image source={{ uri: attachment.uri }} style={{ width: 44, height: 44, borderRadius: 7, backgroundColor: C.field }} resizeMode="cover" />
                    ) : (
                      <Ionicons name={String(attachment.mimeType || attachment.type || "").startsWith("video") ? "videocam-outline" : String(attachment.mimeType || attachment.type || "").startsWith("audio") ? "musical-notes-outline" : "document-attach-outline"} size={25} color={C.blue} />
                    )}
                    <View style={{ flex: 1, marginLeft: 7 }}>
                      <Text numberOfLines={1} style={{ color: C.text }}>{attachment.name || attachment.fileName || "Attachment selected"}</Text>
                      <Text style={{ color: C.muted, fontSize: 10 }}>Ready to send · uploads when you tap Send</Text>
                    </View>
                    <TouchableOpacity onPress={() => setAttachment(null)}><Ionicons name="close-circle" size={20} color={C.muted} /></TouchableOpacity>
                  </View>
                ) : null}
                <View style={{ minHeight: 58, flexDirection: "row", alignItems: "center", gap: compactScreen ? 6 : 9 }}>
                  <TouchableOpacity onPress={takePhoto} disabled={sending} style={{ width: compactScreen ? 40 : 44, height: compactScreen ? 40 : 44, borderRadius: 24, backgroundColor: C.blue, alignItems: "center", justifyContent: "center", opacity: sending ? 0.5 : 1 }} accessibilityRole="button" accessibilityLabel="Take photo">
                    <Ionicons name="camera" size={23} color="#FFFFFF" />
                  </TouchableOpacity>
                  <View style={{ flex: 1, minWidth: 0, minHeight: 48, flexDirection: "row", alignItems: "center", backgroundColor: C.field, borderRadius: 26, paddingLeft: compactScreen ? 10 : 13, paddingRight: 7 }}>
                    <TextInput
                      value={draft}
                      onChangeText={setDraft}
                      placeholder="Message..."
                      placeholderTextColor={C.muted}
                      multiline
                      blurOnSubmit={false}
                      textAlignVertical="center"
                      style={{ flex: 1, minWidth: 0, minHeight: 44, maxHeight: 108, color: C.text, backgroundColor: "transparent", paddingVertical: 9, paddingRight: 5, fontSize: (compactScreen ? 14 : 15) * textScale }}
                    />
                    <TouchableOpacity onPress={() => setEmojiPickerOpen((value) => !value)} accessibilityRole="button" accessibilityLabel="Open emoji picker" style={{ paddingHorizontal: 4, paddingVertical: 8 }}>
                      <Ionicons name="happy-outline" size={compactScreen ? 21 : 23} color={emojiPickerOpen ? C.blue : C.text} />
                    </TouchableOpacity>
                    {(draft.trim() || attachment) ? (
                      <TouchableOpacity onPress={send} disabled={(!draft.trim() && !attachment) || sending} style={{ paddingHorizontal: 3, paddingVertical: 7 }} accessibilityRole="button" accessibilityLabel="Send message">
                        {sending ? <ActivityIndicator color={C.blue} /> : <Ionicons name="arrow-up-circle" size={29} color={C.blue} />}
                      </TouchableOpacity>
                    ) : (
                      <>
                        <TouchableOpacity onPress={pickPhoto} disabled={sending} accessibilityRole="button" accessibilityLabel="Choose photo or video from gallery" style={{ paddingHorizontal: 4, paddingVertical: 8 }}>
                          <Ionicons name="image-outline" size={composerIconSize} color={C.text} />
                        </TouchableOpacity>
                        <TouchableOpacity onPress={pickAttachment} disabled={sending} accessibilityRole="button" accessibilityLabel="Add attachment" style={{ paddingHorizontal: 4, paddingVertical: 8 }}>
                          <Ionicons name="add-circle-outline" size={25} color={C.text} />
                        </TouchableOpacity>
                      </>
                    )}
                  </View>
                  <TouchableOpacity onPress={isVoiceRecording ? stopAndPreviewVoiceRecording : startVoiceRecording} disabled={sending || !!voicePreviewUri} accessibilityRole="button" accessibilityLabel={isVoiceRecording ? "Stop recording and preview" : "Record voice message"} style={{ width: 38, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: isVoiceRecording ? C.danger : "transparent", opacity: sending || voicePreviewUri ? 0.5 : 1 }}>
                    {isVoiceRecording ? <Ionicons name="stop" size={composerIconSize + 1} color="#FFFFFF" /> : <Ionicons name="mic-outline" size={composerIconSize + 1} color={C.blue} />}
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          )}
          <Modal visible={noteComposerOpen} transparent animationType="fade" onRequestClose={() => setNoteComposerOpen(false)}>
            <KeyboardAvoidingView
              style={{ flex: 1 }}
              behavior={Platform.OS === "ios" ? "padding" : "height"}
              keyboardVerticalOffset={0}
            >
            <ScrollView
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              contentContainerStyle={{ flexGrow: 1, justifyContent: "center", paddingHorizontal: 22, paddingVertical: 24 }}
            >
              <View style={{ backgroundColor: C.panel, borderRadius: 20, padding: 18, borderWidth: 1, borderColor: C.line }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
                  <Text style={{ color: C.text, fontSize: 18, fontWeight: "800" }}>Your note</Text>
                  <TouchableOpacity onPress={() => setNoteComposerOpen(false)}><Ionicons name="close" size={23} color={C.text} /></TouchableOpacity>
                </View>
                <TextInput value={noteText} onChangeText={setNoteText} placeholder="Share a thought…" placeholderTextColor={C.muted} maxLength={60} multiline style={{ minHeight: 76, maxHeight: 110, color: C.text, backgroundColor: C.field, borderRadius: 12, padding: 12, textAlignVertical: "top" }} />
                <Text style={{ color: C.muted, fontSize: 10, textAlign: "right", marginTop: 4 }}>{noteText.length}/60</Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 7, marginTop: 12, marginBottom: 7 }}>
                  <Ionicons name="musical-notes-outline" size={19} color={C.blue} />
                  <Text style={{ color: C.text, fontWeight: "700", fontSize: 13 }}>Add a song</Text>
                </View>
                <TextInput value={songTitle} onChangeText={setSongTitle} placeholder="Song title" placeholderTextColor={C.muted} style={{ color: C.text, backgroundColor: C.field, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 8 }} />
                <TextInput value={songUrl} onChangeText={setSongUrl} placeholder="Paste song link (https://…)" placeholderTextColor={C.muted} autoCapitalize="none" keyboardType="url" style={{ color: C.text, backgroundColor: C.field, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 }} />
                <Text style={{ color: C.muted, fontSize: 10, marginTop: 6 }}>Notes 24 ghante baad status ki tarah expire ho jayega.</Text>
                <TouchableOpacity disabled={noteSaving || (!noteText.trim() && !songUrl.trim())} onPress={async () => {
                  setNoteSaving(true);
                  try {
                    const saved = await saveUserNote(noteText.trim(), songUrl.trim() ? { url: songUrl.trim(), title: songTitle.trim() || "Song", artist: "" } : null);
                    setOwnNote(saved.note || { text: noteText.trim(), audioUrl: songUrl.trim() || null, audioTitle: songTitle.trim() || null, username: authSession?.username });
                    setNoteComposerOpen(false);
                  } catch (e) { setError(e?.message || "Note save nahi hua."); }
                  finally { setNoteSaving(false); }
                }} style={{ marginTop: 15, backgroundColor: C.blue, borderRadius: 12, paddingVertical: 12, alignItems: "center", opacity: noteSaving || (!noteText.trim() && !songUrl.trim()) ? 0.5 : 1 }}>
                  <Text style={{ color: "#FFFFFF", fontWeight: "800" }}>{noteSaving ? "Saving…" : "Share note"}</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
            </KeyboardAvoidingView>
          </Modal>
          <Modal visible={!!noteViewer} transparent animationType="fade" onRequestClose={() => setNoteViewer(null)}>
            <TouchableOpacity activeOpacity={1} onPress={() => setNoteViewer(null)} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.42)", justifyContent: "center", paddingHorizontal: 24 }}>
              <TouchableOpacity activeOpacity={1} onPress={() => {}} style={{ width: "100%", maxWidth: 330, alignSelf: "center", backgroundColor: C.panel, borderRadius: 20, padding: 18, borderWidth: 1, borderColor: C.line }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 11, marginBottom: 16 }}>
                  {avatar({ username: noteViewer?.username, displayName: noteViewer?.displayName, avatarUrl: noteViewer?.avatarUrl }, 46)}
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: C.text, fontWeight: "800", fontSize: 15 }}>{noteViewer?.displayName || noteViewer?.username || "Note"}</Text>
                    <Text style={{ color: C.muted, fontSize: 11, marginTop: 2 }}>Note · expires after 24 hours</Text>
                  </View>
                  <TouchableOpacity onPress={() => setNoteViewer(null)} accessibilityRole="button" accessibilityLabel="Close note">
                    <Ionicons name="close" size={22} color={C.text} />
                  </TouchableOpacity>
                </View>
                {!!noteViewer?.text && <Text style={{ color: C.text, fontSize: 17, lineHeight: 25 }}>{noteViewer.text}</Text>}
                {noteViewer?.audioUrl ? (
                  <TouchableOpacity onPress={() => Linking.openURL(noteViewer.audioUrl).catch(() => setError("Song link could not be opened."))} style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 16, padding: 12, borderRadius: 12, backgroundColor: C.field }}>
                    <Ionicons name="play-circle" size={28} color={C.blue} />
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1} style={{ color: C.text, fontWeight: "700" }}>{noteViewer.audioTitle || "Play song"}</Text>
                      <Text style={{ color: C.muted, fontSize: 11, marginTop: 2 }}>Tap to open song</Text>
                    </View>
                    <Ionicons name="open-outline" size={17} color={C.muted} />
                  </TouchableOpacity>
                ) : null}
              </TouchableOpacity>
            </TouchableOpacity>
          </Modal>
          <Modal visible={profileInfoOpen && !!peer} transparent animationType="fade" onRequestClose={() => setProfileInfoOpen(false)}>
            <TouchableOpacity activeOpacity={1} onPress={() => setProfileInfoOpen(false)} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.38)", justifyContent: "flex-end" }}>
              <TouchableOpacity activeOpacity={1} onPress={() => {}} style={{ backgroundColor: "#FFFFFF", borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 22, paddingTop: 24, paddingBottom: 34, alignItems: "center", borderTopWidth: 1, borderColor: C.line }}>
                {avatar(peerDetails, 82)}
                <Text style={{ color: C.text, fontSize: 18, fontWeight: "800", marginTop: 12 }}>{peerDetails?.displayName || peer}</Text>
                <Text style={{ color: C.muted, fontSize: 13, marginTop: 4 }}>@{peer}</Text>
                <View style={{ width: "100%", height: 1, backgroundColor: C.line, marginVertical: 20 }} />
                <View style={{ width: "100%", flexDirection: "row", justifyContent: "space-around" }}>
                  <TouchableOpacity onPress={() => { setProfileInfoOpen(false); onOpenProfile?.(peer); }} accessibilityRole="button" accessibilityLabel={"Open profile for " + peer} style={{ alignItems: "center", gap: 7 }}><Ionicons name="person-circle-outline" size={25} color={C.text} /><Text style={{ color: C.text, fontSize: 12 }}>Profile</Text></TouchableOpacity>
                  <TouchableOpacity onPress={togglePeerMute} disabled={profileActionBusy} accessibilityRole="button" accessibilityLabel={peerMuted ? "Unmute posts from account" : "Mute posts from account"} style={{ alignItems: "center", gap: 7, opacity: profileActionBusy ? 0.5 : 1 }}>
                    <Ionicons name={peerMuted ? "notifications-off-outline" : "notifications-outline"} size={25} color={C.text} />
                    <Text style={{ color: C.text, fontSize: 12 }}>{peerMuted ? "Unmute posts" : "Mute posts"}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={confirmBlockPeer} disabled={profileActionBusy || peerBlocked} accessibilityRole="button" accessibilityLabel={peerBlocked ? "Account blocked" : "Block account"} style={{ alignItems: "center", gap: 7, opacity: profileActionBusy || peerBlocked ? 0.5 : 1 }}>
                    <Ionicons name="ban-outline" size={25} color={C.text} />
                    <Text style={{ color: C.text, fontSize: 12 }}>{peerBlocked ? "Blocked" : "Block"}</Text>
                  </TouchableOpacity>
                </View>
                <TouchableOpacity onPress={() => setProfileInfoOpen(false)} style={{ marginTop: 24, paddingVertical: 12, width: "100%", borderRadius: 12, backgroundColor: C.field, alignItems: "center" }}>
                  <Text style={{ color: C.text, fontWeight: "700" }}>Close</Text>
                </TouchableOpacity>
              </TouchableOpacity>
            </TouchableOpacity>
          </Modal>
          <Modal visible={!!photoPreviewUri} transparent={false} animationType="fade" statusBarTranslucent onRequestClose={() => setPhotoPreviewUri("")}>
            <View style={{ flex: 1, backgroundColor: "#000000" }}>
              <View style={{ height: 58, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "flex-end" }}>
                <TouchableOpacity onPress={() => setPhotoPreviewUri("")} accessibilityRole="button" accessibilityLabel="Close photo" style={{ width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: "#222222" }}>
                  <Ionicons name="close" size={25} color="#FFFFFF" />
                </TouchableOpacity>
              </View>
              {photoPreviewUri ? <Image source={{ uri: photoPreviewUri, headers: authSession?.token ? { Authorization: `Bearer ${authSession.token}` } : undefined }} style={{ flex: 1, width: "100%" }} resizeMode="contain" onError={() => { setPhotoPreviewUri(""); setError("Photo load nahi hui. Internet connection check karein."); }} /> : null}
            </View>
          </Modal>
          {!!error && (
            <View style={{ paddingHorizontal: 14, paddingVertical: 8, backgroundColor: "#FFF1F0", borderTopWidth: 1, borderTopColor: "#F4C7C3" }}>
              <Text style={{ color: C.danger, fontSize: 12 }}>{error}</Text>
            </View>
          )}
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}