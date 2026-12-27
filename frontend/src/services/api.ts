import axios from 'axios';

export const api = axios.create({
  baseURL: '/api/v1',
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 15000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('assetx_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  const activeBizId = localStorage.getItem('assetx_active_business_id');
  if (activeBizId) {
    config.headers['X-Business-Id'] = activeBizId;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('assetx_token');
    }
    return Promise.reject(error);
  }
);
