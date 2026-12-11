/**
 * WeeklyTaskList (Equoria-m1wpx, slice 7): the week's tasks, written as plain lines.
 *
 * Progress is words ("2 of 3"), never a bar, a chart or a tile. A finished task says
 * "Done" in text as well as with its mark, so colour is never the only signal. The server
 * sends authored labels; no task kind or id ever reaches this component.
 */

import { Check } from 'lucide-react';
import type { WeeklyTask } from '@/lib/api/weeklyTasks';

/** "Done", "Not yet", or "2 of 3" — what the player has so far. */
export function taskProgressWords(task: WeeklyTask): string {
  if (task.done) return 'Done';
  if (task.target === 1) return 'Not yet';
  return `${task.count} of ${task.target}`;
}

export function WeeklyTaskList({ tasks }: { tasks: WeeklyTask[] }) {
  return (
    <ol className="weekly-board__tasks" aria-label="This week’s tasks">
      {tasks.map((task) => (
        <li
          key={task.position}
          className="weekly-board__task"
          data-done={task.done ? 'true' : 'false'}
          data-testid={`weekly-task-${task.position}`}
        >
          <span className="weekly-board__task-mark" aria-hidden="true">
            {task.done ? <Check size={16} /> : null}
          </span>
          <span className="weekly-board__task-label">
            {task.label?.trim() || 'A task the week has not named yet'}
          </span>
          <span className="weekly-board__task-progress">{taskProgressWords(task)}</span>
        </li>
      ))}
    </ol>
  );
}
