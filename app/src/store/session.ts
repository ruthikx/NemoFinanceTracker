import { create } from "zustand";
import * as SecureStore from "expo-secure-store";

export type OnboardingState = {
  status?: string;
  step?: string;
  skipped?: string[];
};

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  onboarding?: OnboardingState;
};

type AuthEntry = "login" | "signup";

type SessionState = {
  accessToken: string | null;
  refreshToken: string | null;
  user: SessionUser | null;
  loaded: boolean;
  authEntry: AuthEntry;
  setSession: (accessToken: string, refreshToken: string, user: SessionUser | null) => Promise<void>;
  updateUser: (patch: Partial<SessionUser>) => Promise<void>;
  clearSession: (authEntry?: AuthEntry) => Promise<void>;
  consumeAuthEntry: () => void;
  loadSession: () => Promise<void>;
};

export const useSession = create<SessionState>((set, get) => ({
  accessToken: null,
  refreshToken: null,
  user: null,
  loaded: false,
  authEntry: "login",
  setSession: async (accessToken, refreshToken, user) => {
    await SecureStore.setItemAsync("nemo.access", accessToken);
    await SecureStore.setItemAsync("nemo.refresh", refreshToken);
    await SecureStore.setItemAsync("nemo.user", JSON.stringify(user));
    set({ accessToken, refreshToken, user, loaded: true, authEntry: "login" });
  },
  updateUser: async (patch) => {
    const current = get().user;
    if (!current) return;
    const nextUser: SessionUser = { ...current, ...patch };
    await SecureStore.setItemAsync("nemo.user", JSON.stringify(nextUser));
    set({ user: nextUser });
  },
  clearSession: async (authEntry = "login") => {
    await Promise.all([
      SecureStore.deleteItemAsync("nemo.access"),
      SecureStore.deleteItemAsync("nemo.refresh"),
      SecureStore.deleteItemAsync("nemo.user"),
    ]);
    set({ accessToken: null, refreshToken: null, user: null, loaded: true, authEntry });
  },
  consumeAuthEntry: () => set({ authEntry: "login" }),
  loadSession: async () => {
    const [accessToken, refreshToken, userText] = await Promise.all([
      SecureStore.getItemAsync("nemo.access"),
      SecureStore.getItemAsync("nemo.refresh"),
      SecureStore.getItemAsync("nemo.user"),
    ]);
    let parsedUser: SessionUser | null = null;
    if (userText) {
      try {
        parsedUser = JSON.parse(userText) as SessionUser;
      } catch {
        parsedUser = null;
      }
    }
    set({
      accessToken,
      refreshToken,
      user: parsedUser,
      loaded: true,
    });
  },
}));
