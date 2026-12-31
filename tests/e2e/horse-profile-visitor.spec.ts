import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { seedOwnedHorse, type SeededHorse } from './fixtures/ownedHorses';
import { createSeededPlayerSession } from './fixtures/seededPlayer';
import { createAuthedSession, csrfMutate } from './helpers/api';
import { loadE2ePrisma } from './helpers/e2eTestStack.mjs';

test('a visitor can follow bloodlines without inheriting owner controls', async ({ browser }) => {
  const prisma = await loadE2ePrisma();
  const owner = await createSeededPlayerSession(browser);
  const visitor = await createAuthedSession(browser);
  const stamp = randomUUID().slice(0, 8);
  const horses: SeededHorse[] = [];

  try {
    const starter = await owner.request.get(`/api/v1/horses/${owner.starterHorseId}`);
    expect(starter.ok()).toBeTruthy();
    const { breedId } = (await starter.json()).data;
    // Both pages address specific horses and do not select them from a stable list.
    const options = { requireHorseListVisibility: false };
    const granddam = await seedOwnedHorse(
      owner,
      { breedId, name: `Granddam ${stamp}`, sex: 'mare', age: 26 },
      options
    );
    horses.push(granddam);
    const sire = await seedOwnedHorse(
      owner,
      { breedId, name: `Retired Sire ${stamp}`, sex: 'stallion', age: 22 },
      options
    );
    horses.push(sire);
    const offspring = await seedOwnedHorse(
      visitor,
      { breedId, name: `Offspring ${stamp}`, sex: 'mare', age: 4 },
      options
    );
    horses.push(offspring);
    await prisma.$transaction([
      prisma.horse.update({ where: { id: sire.id }, data: { damId: granddam.id } }),
      prisma.horse.update({ where: { id: offspring.id }, data: { sireId: sire.id } }),
    ]);

    const ownerPage = await owner.context.newPage();
    await ownerPage.goto(`/horses/${sire.id}`);
    await expect(
      ownerPage.getByRole('button', { name: 'Nominate horse to the Hall of Fame' })
    ).toBeVisible();

    const page = await visitor.context.newPage();
    const nominationRequests: string[] = [];
    page.on('request', (request) => {
      const { pathname } = new URL(request.url());
      if (pathname === `/api/v1/hall-of-fame/horses/${sire.id}`) {
        nominationRequests.push(pathname);
      }
    });
    await page.goto(`/horses/${offspring.id}`);
    await page.getByRole('tab', { name: 'Training' }).click();
    await expect(page.getByTestId('training-tab')).toBeVisible();
    await page.getByRole('button', { name: 'View Parents' }).click();

    await expect(page).toHaveURL(new RegExp(`/horses/${sire.id}$`));
    await expect(page.getByRole('heading', { name: sire.name })).toBeVisible();
    await expect(page.getByTestId('horse-owner-line')).toHaveText(`Owned by ${owner.username}`);
    await expect
      .soft(page.getByRole('tab', { name: 'Overview' }))
      .toHaveAttribute('aria-selected', 'true');
    await expect.soft(page.getByTestId('training-tab')).toHaveCount(0);
    await expect(
      page.getByRole('tab', { name: /^(Training|Progression|Tack|Health & Vet)$/ })
    ).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: /Edit horse name|Train This Horse|Enter Competition/ })
    ).toHaveCount(0);

    await page.getByRole('tab', { name: 'Overview' }).click();
    await expect(page.getByTestId('horse-detail-breed')).toBeVisible();
    await page.getByRole('tab', { name: 'Pedigree' }).click();
    // Old contract: the Pedigree tab had a "View Dam Profile" link. Replaced by the
    // owner's studbook rulings (BF-05-06, 2026-12-07): a five-generation tree across an
    // open book, where the dam is linked from the tree as "Dam: <name>".
    await expect(
      page
        .getByTestId('pedigree-dam')
        .getByRole('link', { name: `Dam: ${granddam.name}`, exact: true })
    ).toHaveAttribute('href', `/horses/${granddam.id}`);
    await page.getByRole('tab', { name: 'Progeny' }).click();
    const progeny = page.getByRole('tabpanel', { name: 'Progeny' });
    await expect(progeny.getByRole('link', { name: offspring.name })).toHaveAttribute(
      'href',
      `/horses/${offspring.id}`
    );

    const rename = await csrfMutate(visitor, 'PATCH', `/api/v1/horses/${sire.id}/name`, {
      name: 'Visitor Rename',
    });
    expect(rename.status()).toBe(404);
    const nominate = await csrfMutate(visitor, 'POST', '/api/v1/hall-of-fame/nominations', {
      horseId: sire.id,
    });
    expect(nominate.status()).toBe(404);
    const unmodified = await owner.request.get(`/api/v1/horses/${sire.id}`);
    expect(unmodified.ok()).toBeTruthy();
    expect((await unmodified.json()).data.name).toBe(sire.name);
    await expect.soft(page.getByTestId('hall-of-fame-nomination')).toHaveCount(0);
    expect.soft(nominationRequests).toEqual([]);

    await progeny.getByRole('link', { name: offspring.name }).click();
    await expect(page).toHaveURL(new RegExp(`/horses/${offspring.id}$`));
    await expect(page.getByRole('heading', { name: offspring.name })).toBeVisible();
  } finally {
    await visitor.context.close();
    await owner.context.close();
    await rm(owner.storageStatePath, { force: true });
    await prisma.$transaction([
      ...horses.reverse().map(({ id }) => prisma.horse.delete({ where: { id } })),
      prisma.horse.delete({ where: { id: owner.starterHorseId } }),
      prisma.user.delete({ where: { id: owner.userId } }),
    ]);
  }
});

// Equoria-ntb0f: the player's own read of another player's horse answered 404 and is asked
// again on every return to the window. The visitor page must not be redrawn for it.
test('a visitor keeps an opened control after leaving the window and returning', async ({
  browser,
}) => {
  const prisma = await loadE2ePrisma();
  const owner = await createSeededPlayerSession(browser);
  const visitor = await createAuthedSession(browser);
  const stamp = randomUUID().slice(0, 8);
  const horses: SeededHorse[] = [];

  try {
    const starter = await owner.request.get(`/api/v1/horses/${owner.starterHorseId}`);
    expect(starter.ok()).toBeTruthy();
    const { breedId } = (await starter.json()).data;
    const options = { requireHorseListVisibility: false };
    const stallion = await seedOwnedHorse(
      owner,
      { breedId, name: `Standing Sire ${stamp}`, sex: 'stallion', age: 7 },
      options
    );
    horses.push(stallion);
    horses.push(
      await seedOwnedHorse(
        visitor,
        { breedId, name: `Visiting Mare ${stamp}`, sex: 'mare', age: 4 },
        options
      )
    );
    await prisma.$transaction([
      prisma.horse.update({
        where: { id: stallion.id },
        data: { studStatus: 'At Public Stud', studFee: 500 },
      }),
    ]);

    const page = await visitor.context.newPage();
    await page.goto(`/horses/${stallion.id}?tab=stud-sale`);
    await page.getByRole('button', { name: new RegExp(`^Breed to ${stallion.name}`) }).click();
    const picker = page.getByLabel('Choose one of your mares');
    await expect(picker).toBeVisible();

    // Hold the own read, so the page is looked at while it is under way.
    let release: () => void = () => {};
    const held = new Promise<void>((done) => (release = done));
    let ownReads = 0;
    // The read carries a cache-busting query; the visit read is a longer path.
    const ownRead = new RegExp(`/api/v1/horses/${stallion.id}(\\?|$)`);
    await page.route(ownRead, async (route) => {
      ownReads += 1;
      await held;
      await route.continue();
    });
    // Gathered as they come: a wait left pending would hide the assertion that failed.
    const answers: number[] = [];
    page.on('response', (response) => {
      if (ownRead.test(response.url())) answers.push(response.status());
    });

    for (const state of ['hidden', 'visible']) {
      await page.evaluate((value) => {
        Object.defineProperty(document, 'visibilityState', {
          configurable: true,
          get: () => value,
        });
        window.dispatchEvent(new Event('visibilitychange'));
      }, state);
    }

    await expect.poll(() => ownReads).toBe(1);
    await expect(page.getByLabel('Loading horse details')).toHaveCount(0);
    await expect(picker).toBeVisible();
    release();
    await expect.poll(() => answers).toEqual([404]);
    await expect(page.getByLabel('Loading horse details')).toHaveCount(0);
    await expect(picker).toBeVisible();
    await expect(page.getByTestId('horse-owner-line')).toHaveText(`Owned by ${owner.username}`);
  } finally {
    await visitor.context.close();
    await owner.context.close();
    await rm(owner.storageStatePath, { force: true });
    await prisma.$transaction([
      ...horses.reverse().map(({ id }) => prisma.horse.delete({ where: { id } })),
      prisma.horse.delete({ where: { id: owner.starterHorseId } }),
      prisma.user.delete({ where: { id: owner.userId } }),
    ]);
  }
});
