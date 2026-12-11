import { apiClient } from '../http/apiClient.js';

export interface CustomBarnHorse {
  id: number;
  name: string;
  sex: string;
  age: number | null;
  dateOfBirth: string;
  customBarnId: number | null;
  automaticCategory: 'colts' | 'fillies' | 'stallions' | 'mares' | 'retired' | 'unknown';
}

export interface CustomBarn {
  id: number;
  userId: string;
  name: string;
  isActive: boolean;
  createdAt: string;
  horses: CustomBarnHorse[];
}

export interface CustomBarnRoster {
  slots: number;
  horses: CustomBarnHorse[];
  barns: CustomBarn[];
}

export const customBarnsApi = {
  list: () => apiClient.get<CustomBarnRoster>('/api/v1/custom-barns'),
  create: (name: string) => apiClient.post<CustomBarn>('/api/v1/custom-barns', { name }),
  rename: (barnId: number, name: string) =>
    apiClient.patch<CustomBarn>(`/api/v1/custom-barns/${barnId}`, { name }),
  remove: (barnId: number) => apiClient.delete<{ deleted: true }>(`/api/v1/custom-barns/${barnId}`),
  setActive: (barnId: number | null) =>
    barnId === null
      ? apiClient.delete<null>('/api/v1/custom-barns/active')
      : apiClient.put<CustomBarn>(`/api/v1/custom-barns/${barnId}/active`, {}),
  assignHorse: (barnId: number, horseId: number) =>
    apiClient.put<{ id: number; customBarnId: number }>(
      `/api/v1/custom-barns/${barnId}/horses/${horseId}`,
      {}
    ),
  unassignHorse: (horseId: number) =>
    apiClient.delete<{ id: number; customBarnId: null }>(`/api/v1/custom-barns/horses/${horseId}`),
};
