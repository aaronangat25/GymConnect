import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  type LoginPayload,
  type RegisterPayload,
  loginUser,
  logoutUser,
  refreshSession,
  registerUser,
} from "../api/auth";
import { fetchSystemHealth } from "../api/system";
import type { UserProfile } from "../schemas/auth";
import type { HealthResponse } from "../schemas/system";

export interface AuthContextValue {
  user: UserProfile | null;
  accessToken: string | null;
  isLoading: boolean;
  demoMode: boolean;
  apiHealth: HealthResponse | null;
  healthError: boolean;
  login: (payload: LoginPayload) => Promise<UserProfile>;
  register: (payload: RegisterPayload) => Promise<UserProfile>;
  logout: () => Promise<void>;
  refreshHealth: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [apiHealth, setApiHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<boolean>(false);

  const refreshHealth = useCallback(async (): Promise<void> => {
    try {
      const health = await fetchSystemHealth();
      setApiHealth(health);
      setHealthError(false);
    } catch {
      setHealthError(true);
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function bootstrap(): Promise<void> {
      const healthPromise = fetchSystemHealth()
        .then((health) => {
          if (!active) return;
          setApiHealth(health);
          setHealthError(false);
        })
        .catch(() => {
          if (!active) return;
          setHealthError(true);
        });

      const sessionPromise = refreshSession()
        .then((authData) => {
          if (!active) return;
          setAccessToken(authData.access_token);
          setUser(authData.user);
        })
        .catch(() => {
          if (!active) return;
          setAccessToken(null);
          setUser(null);
        });

      await Promise.all([healthPromise, sessionPromise]);
      if (active) {
        setIsLoading(false);
      }
    }

    void bootstrap();

    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (payload: LoginPayload): Promise<UserProfile> => {
    const response = await loginUser(payload);
    setAccessToken(response.access_token);
    setUser(response.user);
    return response.user;
  }, []);

  const register = useCallback(
    async (payload: RegisterPayload): Promise<UserProfile> => {
      const response = await registerUser(payload);
      setAccessToken(response.access_token);
      setUser(response.user);
      return response.user;
    },
    [],
  );

  const logout = useCallback(async (): Promise<void> => {
    try {
      await logoutUser();
    } catch {
      // Clear local memory state even if the cookie was already expired.
    } finally {
      setAccessToken(null);
      setUser(null);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      accessToken,
      isLoading,
      demoMode: apiHealth?.demo_mode ?? false,
      apiHealth,
      healthError,
      login,
      register,
      logout,
      refreshHealth,
    }),
    [
      user,
      accessToken,
      isLoading,
      apiHealth,
      healthError,
      login,
      register,
      logout,
      refreshHealth,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider.");
  }
  return ctx;
}
