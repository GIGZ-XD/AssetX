import React, { createContext, useContext, useEffect, useState } from 'react';
import { api } from '@/services/api';
import type { Business, User } from '@/types';

interface AuthContextType {
  user: User | null;
  business: Business | null;
  isInitialized: boolean | null;
  loading: boolean;
  login: (token: string) => Promise<void>;
  logout: () => void;
  refreshBusiness: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [business, setBusiness] = useState<Business | null>(null);
  const [isInitialized, setIsInitialized] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchUserAndBusiness = async () => {
    try {
      const [meRes, bizRes] = await Promise.all([
        api.get('/auth/me'),
        api.get('/auth/business'),
      ]);
      setUser(meRes.data);
      setBusiness(bizRes.data);
    } catch {
      localStorage.removeItem('assetx_token');
      setUser(null);
      setBusiness(null);
    }
  };

  useEffect(() => {
    const init = async () => {
      try {
        const statusRes = await api.get('/auth/setup-status');
        setIsInitialized(statusRes.data.is_initialized);
      } catch {
        setIsInitialized(true);
      }
      const token = localStorage.getItem('assetx_token');
      if (token) {
        await fetchUserAndBusiness();
      }
      setLoading(false);
    };
    init();
  }, []);

  const login = async (token: string) => {
    localStorage.setItem('assetx_token', token);
    setIsInitialized(true);
    await fetchUserAndBusiness();
  };

  const logout = () => {
    localStorage.removeItem('assetx_token');
    setUser(null);
    setBusiness(null);
  };

  const refreshBusiness = async () => {
    const bizRes = await api.get('/auth/business');
    setBusiness(bizRes.data);
  };

  return (
    <AuthContext.Provider
      value={{ user, business, isInitialized, loading, login, logout, refreshBusiness }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
