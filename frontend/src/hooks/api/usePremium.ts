/** The signed-in player's own Premium (Equoria-hoawb.3). */

import { useQuery } from '@tanstack/react-query';
import { premiumApi } from '@/lib/api/premium';

export function useOwnPremium() {
  return useQuery({ queryKey: ['premium', 'own'], queryFn: premiumApi.own });
}
