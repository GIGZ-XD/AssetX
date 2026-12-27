import React, { createContext, useContext, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api';
import type { Business, User } from '@/types';

interface AuthContextType {
  user: User | null;
  business: Business | null;
  businesses: Business[];
  isInitialized: boolean | null;
  loading: boolean;
  login: (token: string) => Promise<void>;
  logout: () => void;
  refreshBusiness: () => Promise<void>;
  switchBusiness: (businessId: number) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const qc = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [business, setBusiness] = useState<Business | null>(null);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [isInitialized, setIsInitialized] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchUserAndBusiness = async () => {
    try {
      const [meRes, bizListRes, activeRes] = await Promise.all([
        api.get('/auth/me'),
        api.get('/businesses'),
        api.get('/businesses/active'),
      ]);
      setUser(meRes.data);
      setBusinesses(bizListRes.data);
      setBusiness(activeRes.data);
      localStorage.setItem('assetx_active_business_id', String(activeRes.data.id));
    } catch {
      localStorage.removeItem('assetx_token');
      localStorage.removeItem('assetx_active_business_id');
      setUser(null);
      setBusiness(null);
      setBusinesses([]);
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
    localStorage.removeItem('assetx_active_business_id');
    setUser(null);
    setBusiness(null);
    setBusinesses([]);
    qc.clear();
  };

  const refreshBusiness = async () => {
    const [bizListRes, activeRes] = await Promise.all([
      api.get('/businesses'),
      api.get('/businesses/active'),
    ]);
    setBusinesses(bizListRes.data);
    setBusiness(activeRes.data);
  };

  const switchBusiness = async (businessId: number) => {
    localStorage.setItem('assetx_active_business_id', String(businessId));
    const res = await api.post(`/businesses/${businessId}/activate`);
    setBusiness(res.data);
    qc.clear();
    await qc.invalidateQueries();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        business,
        businesses,
        isInitialized,
        loading,
        login,
        logout,
        refreshBusiness,
        switchBusiness,
      }}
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
