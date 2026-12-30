/**
 * Train a horse at the fee its button shows (Equoria-6ylxn.3), for the horse page's Training
 * tab and the Training Center's popup.
 *
 * A press sends the fee drawn on the button. When the horse's trainer charges another one now,
 * nothing is charged and the refusal's fee goes on the button at once, and everywhere else
 * that shows it, until the assignments have been read again (`feeOnly`, useHorseTrainer).
 * The re-read is never awaited, so one that hangs or fails cannot keep the button disabled.
 *
 * One press sends one session (Equoria-4ixyu.8). Whether this horse is being trained is read
 * from the mutation cache, so a page left and opened again still knows, and another horse is
 * free meanwhile. A handler asks `isTrainingNow()` first: a second press can come before
 * `isTraining` has been drawn.
 *
 * In its own file because useTrainers and useMarketplace already import useTraining.
 */

import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { TrainingPress } from '@/lib/api-client';
import { currentPriceOf } from './useMarketplace';
import { useMutationCacheNow } from './useMutatingNow';
import { correctHorseTrainerFee, useHorseTrainer } from './useTrainers';
import { trainingQueryKeys, useTrainHorse } from './useTraining';

/** Whether a session for this horse is on its way, wherever it was pressed. */
const isBeingTrained = (client: QueryClient, horseId: number): boolean =>
  client.isMutating({
    mutationKey: trainingQueryKeys.train(),
    predicate: ({ state }) => (state.variables as TrainingPress | undefined)?.horseId === horseId,
  }) > 0;

export function useTrainAtShownFee(horseId: number) {
  const queryClient = useQueryClient();
  const trainer = useHorseTrainer(horseId);
  const { mutateAsync } = useTrainHorse();
  const isTraining = useMutationCacheNow((client) => isBeingTrained(client, horseId));
  const isTrainingNow = () => isBeingTrained(queryClient, horseId);
  const { fee, feeOnly } = trainer;

  const train = async (discipline: string) => {
    try {
      // No fee on the button (the trainer could not be read) sends none.
      return await mutateAsync({ horseId, discipline, price: fee > 0 ? fee : null });
    } catch (error) {
      const currentPrice = currentPriceOf(error);
      if (currentPrice !== undefined) {
        correctHorseTrainerFee(queryClient, horseId, currentPrice);
        // The trainer's stars also decide what the session adds.
        void queryClient.invalidateQueries({
          queryKey: trainingQueryKeys.status(horseId, discipline),
        });
      }
      throw error;
    }
  };

  return { train, isTraining, isTrainingNow, fee, feeOnly, trainer };
}
