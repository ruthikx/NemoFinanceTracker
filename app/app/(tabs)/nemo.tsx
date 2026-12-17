import { type ComponentRef, useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import { apiBaseUrl, apiRequest } from "../../src/api/client";
import { AuthError } from "../../src/components/AuthUI";
import { TabIcon } from "../../src/components/GoldIcons";
import { Nemo, type NemoMood } from "../../src/components/Nemo";
import { useSession } from "../../src/store/session";
import { darkGoldTheme, radii, spacing } from "../../src/theme/theme";

type ChatMessage = {
  role: "user" | "assistant" | string;
  content: string;
};

const SUGGESTED_PROMPTS = [
  "How much is safe to spend?",
  "Where am I spending most?",
  "Can I afford a ₹2,000 treat?",
  "How can I reach my goals faster?",
];

function FormattedMessageText({
  content,
  isUser,
}: {
  content: string;
  isUser: boolean;
}) {
  if (isUser) {
    return <Text style={styles.userText}>{content}</Text>;
  }

  const parts = content.split(/(\*\*[^*]+\*\*)/g);
  return (
    <Text style={styles.assistantText}>
      {parts.map((part, index) => {
        if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
          return (
            <Text key={index} style={styles.assistantBold}>
              {part.slice(2, -2)}
            </Text>
          );
        }
        return <Text key={index}>{part}</Text>;
      })}
    </Text>
  );
}

export default function NemoScreen() {
  const token = useSession((state) => state.accessToken);
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [initializing, setInitializing] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);

  useEffect(() => {
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const showSub = Keyboard.addListener(showEvent, () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const openConversation = useCallback(async () => {
    if (!token) return;
    setInitializing(true);
    setError("");
    try {
      const list = await apiRequest<{ conversations: Array<{ _id: string }> }>(
        "/conversations",
        { token },
      );
      let activeId = list.conversations[0]?._id;
      if (!activeId) {
        const created = await apiRequest<{ conversation: { _id: string } }>("/conversations", {
          method: "POST",
          token,
        });
        activeId = created.conversation._id;
      }
      setConversationId(activeId);
      const detail = await apiRequest<{ messages: ChatMessage[] }>(
        `/conversations/${activeId}`,
        { token },
      );
      setMessages(detail.messages);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not start chat");
    } finally {
      setInitializing(false);
    }
  }, [token]);

  useEffect(() => {
    void openConversation();
  }, [openConversation]);

  async function startNewChat() {
    if (!token || loading) return;
    setInitializing(true);
    setError("");
    try {
      const created = await apiRequest<{ conversation: { _id: string } }>("/conversations", {
        method: "POST",
        token,
      });
      setConversationId(created.conversation._id);
      setMessages([]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not start new chat");
    } finally {
      setInitializing(false);
    }
  }

  async function send(overridePrompt?: string) {
    const content = (overridePrompt ?? input).trim();
    if (!token || !conversationId || !content || loading) return;

    if (!overridePrompt) setInput("");
    setMessages((items) => [...items, { role: "user", content }]);
    setLoading(true);
    setError("");
    try {
      const response = await fetch(
        `${apiBaseUrl}/api/v1/conversations/${conversationId}/messages`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ content }),
        },
      );
      if (!response.ok) throw new Error("Nemo could not answer right now");
      const answer = await response.text();
      setMessages((items) => [...items, { role: "assistant", content: answer }]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not reach Nemo");
      if (!overridePrompt) setInput(content);
    } finally {
      setLoading(false);
    }
  }

  const mood: NemoMood = loading
    ? "thinking"
    : messages.some((m) => m.role === "assistant" && /overspend|over budget|tight|deficit/i.test(m.content))
      ? "concerned"
      : messages.length
        ? "happy"
        : "idle";

  const canSend = Boolean(input.trim()) && !loading && Boolean(conversationId);
  const composerBottomGap = keyboardVisible ? 10 : Math.max(insets.bottom, 12) + 76;

  return (
    <View style={styles.root}>
      {/* Ambient dark-gold radial backdrop */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%" viewBox="0 0 400 860" preserveAspectRatio="xMidYMid slice">
          <Defs>
            <RadialGradient id="nemoTopGlow" cx="50%" cy="16%" r="52%">
              <Stop offset="0%" stopColor="#D99B26" stopOpacity="0.34" />
              <Stop offset="45%" stopColor="#8F5E0F" stopOpacity="0.14" />
              <Stop offset="100%" stopColor="#090806" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="400" height="860" fill="#090806" />
          <Rect x="0" y="0" width="400" height="520" fill="url(#nemoTopGlow)" />
        </Svg>
      </View>

      <SafeAreaView style={styles.safeArea} edges={["top"]}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          keyboardVerticalOffset={Platform.OS === "ios" ? 6 : 0}
        >
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <Nemo mood={mood} size={46} />
              <View>
                <Text style={styles.headerTitle}>Nemo AI</Text>
                <Text style={styles.headerSub}>
                  {loading ? "Analyzing your numbers..." : "Personal finance companion"}
                </Text>
              </View>
            </View>

            <Pressable
              onPress={startNewChat}
              disabled={loading || initializing}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.newChatPill,
                pressed && { opacity: 0.78 },
                (loading || initializing) && { opacity: 0.5 },
              ]}
            >
              <Text style={styles.newChatText}>+ New chat</Text>
            </Pressable>
          </View>

          {/* Messages */}
          <ScrollView
            ref={scrollRef}
            style={styles.chatList}
            contentContainerStyle={styles.chatContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
          >
            {initializing ? (
              <View style={styles.centerState}>
                <ActivityIndicator color={darkGoldTheme.goldBright} />
                <Text style={styles.centerSub}>Opening your chat...</Text>
              </View>
            ) : messages.length === 0 ? (
              <View style={styles.welcomeWrap}>
                <Nemo mood="idle" size={88} />
                <Text style={styles.welcomeTitle}>Ask Nemo anything</Text>
                <Text style={styles.welcomeSub}>
                  Grounded in your live income, budgets, spending, and savings goals.
                </Text>

                <View style={styles.promptGrid}>
                  {SUGGESTED_PROMPTS.map((prompt) => (
                    <Pressable
                      key={prompt}
                      onPress={() => void send(prompt)}
                      style={({ pressed }) => [
                        styles.promptChip,
                        pressed && { opacity: 0.8 },
                      ]}
                    >
                      <Text style={styles.promptChipText}>{prompt}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : (
              messages.map((message, index) => {
                const isUser = message.role === "user";
                return (
                  <View
                    key={`${index}-${message.role}`}
                    style={[
                      styles.bubble,
                      isUser ? styles.userBubble : styles.assistantBubble,
                    ]}
                  >
                    {!isUser ? <Text style={styles.assistantLabel}>NEMO</Text> : null}
                    <FormattedMessageText content={message.content} isUser={isUser} />
                  </View>
                );
              })
            )}

            {loading ? (
              <View style={[styles.bubble, styles.assistantBubble, styles.thinkingBubble]}>
                <ActivityIndicator size="small" color={darkGoldTheme.goldBright} />
                <Text style={styles.thinkingText}>Crunching your numbers...</Text>
              </View>
            ) : null}

            <AuthError message={error} />
          </ScrollView>

          {/* Composer */}
          <View
            style={[
              styles.composerWrap,
              { marginBottom: composerBottomGap },
              inputFocused && styles.composerFocused,
            ]}
          >
            <TextInput
              accessibilityLabel="Message Nemo"
              style={styles.input}
              value={input}
              onChangeText={setInput}
              placeholder="Ask Nemo about your money..."
              placeholderTextColor={darkGoldTheme.textMuted}
              selectionColor={darkGoldTheme.goldBright}
              multiline
              maxLength={4000}
              onFocus={() => setInputFocused(true)}
              onBlur={() => setInputFocused(false)}
            />
            <Pressable
              onPress={() => void send()}
              disabled={!canSend}
              accessibilityRole="button"
              accessibilityLabel="Send message"
              style={({ pressed }) => [
                styles.sendButton,
                !canSend && styles.sendButtonDisabled,
                pressed && canSend && { transform: [{ scale: 0.94 }] },
              ]}
            >
              <TabIcon
                name="send"
                color={canSend ? darkGoldTheme.textOnGold : darkGoldTheme.textMuted}
                size={18}
              />
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: darkGoldTheme.bg,
  },
  safeArea: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm + 4,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(218, 168, 66, 0.10)",
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  headerTitle: {
    color: darkGoldTheme.textPrimary,
    fontSize: 20,
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  headerSub: {
    color: darkGoldTheme.textSecondary,
    fontSize: 12,
    fontWeight: "500",
    marginTop: 1,
  },
  newChatPill: {
    backgroundColor: "rgba(28, 22, 11, 0.92)",
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorderStrong,
    borderRadius: radii.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  newChatText: {
    color: darkGoldTheme.goldBright,
    fontSize: 12,
    fontWeight: "700",
  },
  chatList: {
    flex: 1,
  },
  chatContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    flexGrow: 1,
  },
  centerState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  centerSub: {
    color: darkGoldTheme.textSecondary,
    fontSize: 14,
  },
  welcomeWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: spacing.lg,
  },
  welcomeTitle: {
    color: darkGoldTheme.textPrimary,
    fontSize: 22,
    fontWeight: "800",
    letterSpacing: -0.4,
    marginTop: spacing.md,
  },
  welcomeSub: {
    color: darkGoldTheme.textSecondary,
    fontSize: 13,
    textAlign: "center",
    lineHeight: 19,
    maxWidth: 290,
    marginTop: 6,
    marginBottom: spacing.lg,
  },
  promptGrid: {
    width: "100%",
    gap: 8,
  },
  promptChip: {
    backgroundColor: darkGoldTheme.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorder,
    paddingHorizontal: 15,
    paddingVertical: 12,
  },
  promptChipText: {
    color: darkGoldTheme.goldBright,
    fontSize: 14,
    fontWeight: "600",
  },
  bubble: {
    maxWidth: "86%",
    borderRadius: 20,
    paddingHorizontal: 15,
    paddingVertical: 12,
    marginBottom: 10,
  },
  userBubble: {
    alignSelf: "flex-end",
    backgroundColor: darkGoldTheme.goldBright,
    borderBottomRightRadius: 6,
  },
  assistantBubble: {
    alignSelf: "flex-start",
    backgroundColor: darkGoldTheme.card,
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorder,
    borderBottomLeftRadius: 6,
  },
  assistantLabel: {
    color: darkGoldTheme.goldBright,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
    marginBottom: 4,
  },
  userText: {
    color: darkGoldTheme.textOnGold,
    fontSize: 15,
    fontWeight: "600",
    lineHeight: 21,
  },
  assistantText: {
    color: darkGoldTheme.textPrimary,
    fontSize: 15,
    fontWeight: "400",
    lineHeight: 22,
  },
  assistantBold: {
    color: darkGoldTheme.goldBright,
    fontWeight: "800",
  },
  thinkingBubble: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  thinkingText: {
    color: darkGoldTheme.textSecondary,
    fontSize: 13,
    fontWeight: "600",
  },
  composerWrap: {
    flexDirection: "row",
    alignItems: "flex-end",
    marginHorizontal: spacing.lg,
    marginTop: 6,
    backgroundColor: "rgba(22, 18, 11, 0.96)",
    borderRadius: 26,
    borderWidth: 1,
    borderColor: darkGoldTheme.cardBorder,
    paddingLeft: 16,
    paddingRight: 7,
    paddingVertical: 6,
    gap: 8,
  },
  composerFocused: {
    borderColor: darkGoldTheme.inputFocusBorder,
  },
  input: {
    flex: 1,
    color: darkGoldTheme.textPrimary,
    fontSize: 15,
    fontWeight: "500",
    maxHeight: 100,
    paddingTop: 8,
    paddingBottom: 8,
  },
  sendButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: darkGoldTheme.goldBright,
    alignItems: "center",
    justifyContent: "center",
  },
  sendButtonDisabled: {
    backgroundColor: "rgba(255, 248, 228, 0.08)",
  },
});
