/**
 * Train a horse at the fee its button shows (Equoria-6ylxn.3), for the horse page's Training
 * tab and the Training Center's popup.
 *
 * A press sends the fee drawn on the button. When the horse's trainer charges another one now,
 * nothing is charged and the refusal's fee goes on the button at once. Until the assignments
 * have been read again that fee is all that is known (`feeOnly`): who trains the horse may
 * have changed too. The re-read is never awaited, so one that hangs or fails cannot keep the
 * button disabled.
 *
 * In its own file because useTrainers and useMarketplace already import useTraining.
 */

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { currentPriceOf } from './useMarketplace';
import { trainerKeys, useHorseTrainer } from './useTrainers';
import { trainingQueryKeys, useTrainHorse } from './useTraining';

export function useTrainAtShownFee(horseId: number) {
  const queryClient = useQueryClient();
  const trainer = useHorseTrainer(horseId);
  const { mutateAsync, isPending } = useTrainHorse();
  // The fee a refusal named, and the assignments read it is newer than.
  const [refused, setRefused] = useState<{ horseId: number; fee: number; readAt: number }>();

  const feeOnly = refused?.horseId === horseId && refused.readAt === trainer.dataUpdatedAt;
  const fee = feeOnly ? refused.fee : trainer.fee;

  const train = async (discipline: string) => {
    try {
      // No fee on the button (the trainer could not be read) sends none.
      return await mutateAsync({ horseId, discipline, price: fee > 0 ? fee : null });
    } catch (error) {
      const currentPrice = currentPriceOf(error);
      if (currentPrice !== undefined) {
        const readAt = queryClient.getQueryState(trainerKeys.assignments())?.dataUpdatedAt ?? 0;
        setRefused({ horseId, fee: currentPrice, readAt });
        void queryClient.invalidateQueries({ queryKey: trainerKeys.assignments() });
        // The trainer's stars also decide what the session adds.
        void queryClient.invalidateQueries({
          queryKey: trainingQueryKeys.status(horseId, discipline),
        });
      }
      throw error;
    }
  };

  return { train, isTraining: isPending, fee, feeOnly, trainer };
}
