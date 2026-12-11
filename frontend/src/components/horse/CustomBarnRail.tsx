import { useEffect, useState, type FormEvent } from 'react';

import {
  useAssignCustomBarnHorse,
  useCreateCustomBarn,
  useDeleteCustomBarn,
  useRenameCustomBarn,
  useSetActiveCustomBarn,
  useUnassignCustomBarnHorse,
} from '@/hooks/api/useCustomBarns';
import type { CustomBarnRoster } from '@/lib/api/customBarns';
import { userMessageFor } from '@/lib/http/userMessage';
import '@/styles/customBarns.css';

interface Props {
  roster: CustomBarnRoster;
  selectedBarnId: number | null;
  onSelectBarn: (barnId: number) => void;
  /** Called after a barn is deleted so the page can leave the barn's now-empty tab. */
  onBarnDeleted?: (barnId: number) => void;
}

export function CustomBarnRail({ roster, selectedBarnId, onSelectBarn, onBarnDeleted }: Props) {
  const [newName, setNewName] = useState('');
  const [renameValue, setRenameValue] = useState('');
  const [horseId, setHorseId] = useState<number | ''>('');
  const [targetBarnId, setTargetBarnId] = useState<number | ''>('');
  const createBarn = useCreateCustomBarn();
  const renameBarn = useRenameCustomBarn();
  const setActive = useSetActiveCustomBarn();
  const assignHorse = useAssignCustomBarnHorse();
  const deleteBarn = useDeleteCustomBarn();
  const unassignHorse = useUnassignCustomBarnHorse();
  const selectedBarn = roster.barns.find((barn) => barn.id === selectedBarnId) ?? null;
  const freeSlots = roster.slots - roster.barns.length;
  const error =
    createBarn.error ??
    renameBarn.error ??
    setActive.error ??
    assignHorse.error ??
    deleteBarn.error ??
    unassignHorse.error;

  useEffect(() => {
    setRenameValue(selectedBarn?.name ?? '');
  }, [selectedBarn?.id, selectedBarn?.name]);

  const submitCreate = async (event: FormEvent) => {
    event.preventDefault();
    if (!newName.trim()) return;
    await createBarn.mutateAsync(newName);
    setNewName('');
  };

  const submitRename = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedBarn || !renameValue.trim()) return;
    await renameBarn.mutateAsync({ barnId: selectedBarn.id, name: renameValue });
  };

  const submitDelete = async () => {
    if (!selectedBarn) return;
    const barnId = selectedBarn.id;
    await deleteBarn.mutateAsync(barnId);
    onBarnDeleted?.(barnId);
  };

  const submitMove = async (event: FormEvent) => {
    event.preventDefault();
    if (typeof horseId !== 'number' || typeof targetBarnId !== 'number') return;
    await assignHorse.mutateAsync({ barnId: targetBarnId, horseId });
  };

  return (
    <section className="custom-barn-rail" aria-label="Custom barns">
      <div className="custom-barn-rail__heading">
        <div>
          <h2>Lantern Barns</h2>
          <p>
            {roster.barns.length} of {roster.slots} barn slots in use
          </p>
        </div>
        <div className="custom-barn-rail__tabs" aria-label="Private barn groups">
          {roster.barns.map((barn) => (
            <button
              key={barn.id}
              type="button"
              className={barn.id === selectedBarnId ? 'is-selected' : undefined}
              aria-pressed={barn.id === selectedBarnId}
              aria-label={`${barn.name}${barn.isActive ? ' — Active' : ''}`}
              onClick={() => onSelectBarn(barn.id)}
            >
              <span>{barn.name}</span>
              {barn.isActive && <small>Active</small>}
            </button>
          ))}
        </div>
      </div>

      <div className="custom-barn-rail__tools">
        {freeSlots > 0 && (
          <form onSubmit={submitCreate}>
            <label htmlFor="custom-barn-new-name">Name a new barn</label>
            <div>
              <input
                id="custom-barn-new-name"
                value={newName}
                maxLength={40}
                onChange={(event) => setNewName(event.target.value)}
              />
              <button type="submit" disabled={createBarn.isPending || !newName.trim()}>
                Create barn
              </button>
            </div>
          </form>
        )}

        {selectedBarn && (
          <form onSubmit={submitRename}>
            <label htmlFor="custom-barn-rename">Barn name</label>
            <div>
              <input
                id="custom-barn-rename"
                value={renameValue}
                maxLength={40}
                onChange={(event) => setRenameValue(event.target.value)}
              />
              <button type="submit" disabled={renameBarn.isPending || !renameValue.trim()}>
                Rename
              </button>
              <button
                type="button"
                aria-pressed={selectedBarn.isActive}
                onClick={() => setActive.mutate(selectedBarn.isActive ? null : selectedBarn.id)}
                disabled={setActive.isPending}
              >
                {selectedBarn.isActive ? 'Clear Active barn' : 'Make Active for shows'}
              </button>
              <button
                type="button"
                className="custom-barn-rail__danger"
                aria-label={`Delete barn ${selectedBarn.name}`}
                onClick={() => void submitDelete().catch(() => undefined)}
                disabled={deleteBarn.isPending}
              >
                Delete barn
              </button>
            </div>
          </form>
        )}

        {selectedBarn && selectedBarn.horses.length > 0 && (
          <div className="custom-barn-rail__residents">
            <h3>Horses in {selectedBarn.name}</h3>
            <ul>
              {selectedBarn.horses.map((horse) => (
                <li key={horse.id}>
                  <button
                    type="button"
                    aria-label={`Take ${horse.name} out of ${selectedBarn.name}`}
                    onClick={() => unassignHorse.mutate(horse.id)}
                    disabled={unassignHorse.isPending}
                  >
                    Take {horse.name} out
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {roster.barns.length > 0 && roster.horses.length > 0 && (
          <form onSubmit={submitMove} className="custom-barn-rail__move">
            <label htmlFor="custom-barn-horse">Move one horse</label>
            <div>
              <select
                id="custom-barn-horse"
                value={horseId}
                onChange={(event) =>
                  setHorseId(event.target.value ? Number(event.target.value) : '')
                }
              >
                <option value="">Choose a horse…</option>
                {roster.horses.map((horse) => (
                  <option key={horse.id} value={horse.id}>
                    {horse.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Destination barn"
                value={targetBarnId}
                onChange={(event) =>
                  setTargetBarnId(event.target.value ? Number(event.target.value) : '')
                }
              >
                <option value="">Choose a barn…</option>
                {roster.barns.map((barn) => (
                  <option key={barn.id} value={barn.id}>
                    {barn.name}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="custom-barn-rail__primary"
                disabled={
                  assignHorse.isPending ||
                  typeof horseId !== 'number' ||
                  typeof targetBarnId !== 'number'
                }
              >
                Move horse
              </button>
            </div>
          </form>
        )}
      </div>

      {error && (
        <p className="custom-barn-rail__error" role="alert">
          {userMessageFor(error).message}
        </p>
      )}
    </section>
  );
}
