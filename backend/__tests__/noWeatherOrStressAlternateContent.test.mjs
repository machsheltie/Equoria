/**
 * Alternative content (mc:AlternateContent) in office documents for
 * scripts/doctrine-checks/check-no-weather-or-stress.mjs (Equoria-8gl14): a
 * reader shows one alternative of each mc:AlternateContent (Word shows the
 * first mc:Choice it understands, an older reader the mc:Fallback), so the
 * text of the alternatives it does not show can split a banned word
 * (Wea<fallback>zz</fallback>ther shows as Weather in Word). Every master
 * reading still searches all the alternatives' text. Plants files in
 * temporary trees outside the repo, removed in afterEach.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from '@jest/globals';
import { scanWeatherAndStressDetailed } from '../../scripts/doctrine-checks/check-no-weather-or-stress.mjs';
import { makeZip } from './helpers/zipFixture.mjs';

const tempRoots = [];

function makeTree() {
  const root = mkdtempSync(path.join(tmpdir(), 'equoria-weather-stress-'));
  tempRoots.push(root);
  writeBytes(root, 'backend/modules/x/ok.mjs', 'ok\n');
  return root;
}

function writeBytes(root, rel, bytes) {
  const full = path.join(root, rel);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, bytes);
}

afterEach(() => {
  while (tempRoots.length > 0) {
    rmSync(tempRoots.pop(), { recursive: true, force: true });
  }
});

const found = detail => detail.violations.map(v => `${v.file}:${v.line}`).sort();

const contentTypes = {
  name: '[Content_Types].xml',
  data: '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
};
const mcNs = 'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"';
const wordNs = `xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ${mcNs}`;
const wordDoc = body => `<w:document ${wordNs}><w:body>${body}</w:body></w:document>`;
const run = (text, props = '') => `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}<w:t>${text}</w:t></w:r>`;
// An mc:AlternateContent with the given Choices (each [requires, content])
// and, unless it is null, a Fallback.
const alternate = (choices, fallback) => {
  const shown = choices.map(([requires, content]) => `<mc:Choice Requires="${requires}">${content}</mc:Choice>`);
  const last = fallback === null ? '' : `<mc:Fallback>${fallback}</mc:Fallback>`;
  return `<mc:AlternateContent>${shown.join('')}${last}</mc:AlternateContent>`;
};
// A drawing that shows no text (what Word draws for a wps Choice).
const drawing = '<w:r><w:drawing/></w:r>';

function docx(root, rel, body) {
  writeBytes(root, `docs/features/${rel}`, makeZip([contentTypes, { name: 'word/document.xml', data: wordDoc(body) }]));
}
const docEntry = rel => `docs/features/${rel}!/word/document.xml`;

describe('check-no-weather-or-stress: mc:AlternateContent alternatives a reader does not show (Equoria-8gl14)', () => {
  it('leaves out Word Fallback text when a Choice is shown, so letters it splits are found', () => {
    const root = makeTree();
    // The bead's shape: Word shows the wps Choice (a drawing, no text), not
    // the Fallback, so the paragraph reads Weather.
    docx(
      root,
      'fallbackSplit.docx',
      `<w:p>${run('Wea')}${alternate([['wps', drawing]], run('zz'))}${run('ther')}</w:p>`,
    );
    // A Fallback with a line break inside it: the break is not shown either.
    docx(
      root,
      'fallbackBreak.docx',
      `<w:p>${run('Str')}${alternate([['wps', drawing]], '<w:r><w:t>z</w:t><w:br/><w:t>z</w:t></w:r>')}${run('ess')}</w:p>`,
    );
    // A second paragraph's word, after a first line.
    docx(
      root,
      'secondLine.docx',
      `<w:p>${run('ok')}</w:p><w:p>${run('Wea')}${alternate([['w14', run('')]], run('zz'))}${run('ther')}</w:p>`,
    );
    // Shown letters in a character style the readable reading leaves out,
    // white text between them: only the grouped reading joins Wea and ther,
    // and only once the Fallback is left out.
    const strong = '<w:rStyle w:val="Strong"/>';
    docx(
      root,
      'groupedFallback.docx',
      `<w:p>${run('Wea', strong)}${run('yy', '<w:color w:val="FFFFFF"/>')}${alternate([['wps', drawing]], run('zz', strong))}${run('ther', strong)}</w:p>`,
    );
    // Shown letters in two character styles with a hidden run between them:
    // only the reading without hidden runs joins them, once the Fallback is
    // left out.
    docx(
      root,
      'shownFallback.docx',
      `<w:p>${run('Wea', strong)}${run('yy', '<w:vanish/>')}${alternate([['wps', drawing]], run('zz'))}${run('ther', '<w:rStyle w:val="Emphasis"/>')}</w:p>`,
    );
    // Controls: shown text in both alternatives; the Choice's own text.
    docx(root, 'bothShown.docx', `<w:p>${run('Wea')}${alternate([['wps', run('zz')]], run('yy'))}${run('ther')}</w:p>`);
    const detail = scanWeatherAndStressDetailed(root);
    expect(found(detail)).toEqual([
      `${docEntry('fallbackBreak.docx')}:1`,
      `${docEntry('fallbackSplit.docx')}:1`,
      `${docEntry('groupedFallback.docx')}:1`,
      `${docEntry('secondLine.docx')}:2`,
      `${docEntry('shownFallback.docx')}:1`,
    ]);
  });

  it('leaves out Choice text when a reader that does not understand the Choice shows the Fallback', () => {
    const root = makeTree();
    // A reader that does not know wps shows the empty Fallback.
    docx(root, 'choiceSplit.docx', `<w:p>${run('Wea')}${alternate([['wps', run('zz')]], drawing)}${run('ther')}</w:p>`);
    // No Fallback: such a reader shows nothing.
    docx(root, 'choiceOnly.docx', `<w:p>${run('Str')}${alternate([['wps', run('zz')]], null)}${run('ess')}</w:p>`);
    // Word shows the second Choice when it does not know the first's namespace.
    docx(
      root,
      'secondChoice.docx',
      `<w:p>${run('Wea')}${alternate(
        [
          ['x99', run('zz')],
          ['wps', drawing],
        ],
        run('yy'),
      )}${run('ther')}</w:p>`,
    );
    // Nested: the shown Choice holds an alternate of its own whose Choice is shown.
    docx(
      root,
      'nested.docx',
      `<w:p>${run('Wea')}${alternate([['wps', alternate([['w14', drawing]], run('zz'))]], run('yy'))}${run('ther')}</w:p>`,
    );
    // Control: every alternative shows text, so no reader sees the word.
    docx(
      root,
      'allShown.docx',
      `<w:p>${run('Wea')}${alternate(
        [
          ['x99', run('zz')],
          ['wps', run('xx')],
        ],
        run('yy'),
      )}${run('ther')}</w:p>`,
    );
    const detail = scanWeatherAndStressDetailed(root);
    expect(found(detail)).toEqual([
      `${docEntry('choiceOnly.docx')}:1`,
      `${docEntry('choiceSplit.docx')}:1`,
      `${docEntry('nested.docx')}:1`,
      `${docEntry('secondChoice.docx')}:1`,
    ]);
  });

  it('handles alternatives in PowerPoint and Excel parts and with another namespace prefix', () => {
    const root = makeTree();
    const pptNs = `xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ${mcNs}`;
    const aRun = text => `<a:r><a:rPr lang="en-US"/><a:t>${text}</a:t></a:r>`;
    const slide = `<p:sld ${pptNs}><p:cSld><p:spTree><p:sp><p:txBody><a:p>${aRun('Wea')}${alternate([['a14', '']], aRun('zz'))}${aRun('ther')}</a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`;
    writeBytes(
      root,
      'docs/features/slide.pptx',
      makeZip([contentTypes, { name: 'ppt/slides/slide1.xml', data: slide }]),
    );
    const sst =
      `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ${mcNs}><si>` +
      `<r><t>Str</t></r>${alternate([['x14', '']], '<r><t>zz</t></r>')}<r><t>ess</t></r></si></sst>`;
    writeBytes(root, 'docs/features/book.xlsx', makeZip([contentTypes, { name: 'xl/sharedStrings.xml', data: sst }]));
    // The markup-compatibility namespace bound to another prefix.
    const other = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m2="http://schemas.openxmlformats.org/markup-compatibility/2006"><w:body><w:p>${run('Wea')}<m2:AlternateContent><m2:Choice Requires="wps">${drawing}</m2:Choice><m2:Fallback>${run('zz')}</m2:Fallback></m2:AlternateContent>${run('ther')}</w:p></w:body></w:document>`;
    writeBytes(root, 'docs/features/prefix.docx', makeZip([contentTypes, { name: 'word/document.xml', data: other }]));
    const detail = scanWeatherAndStressDetailed(root);
    expect(found(detail)).toEqual([
      'docs/features/book.xlsx!/xl/sharedStrings.xml:1',
      `${docEntry('prefix.docx')}:1`,
      'docs/features/slide.pptx!/ppt/slides/slide1.xml:1',
    ]);
  });

  it('keeps every master finding in alternative text, and reports an alternate with more Choices than it reads', () => {
    const root = makeTree();
    // A whole word inside a Fallback or a Choice is still found.
    docx(root, 'inFallback.docx', `<w:p>${alternate([['wps', drawing]], run('Stress'))}</w:p>`);
    docx(root, 'inChoice.docx', `<w:p>${alternate([['wps', run('weather')]], drawing)}</w:p>`);
    // Four Choices are each read on their own: a reader that knows only the
    // fourth one's namespace sees Weather.
    const four = [
      ['a1', run('zz')],
      ['a2', run('zz')],
      ['a3', run('zz')],
      ['wps', drawing],
    ];
    docx(root, 'fourChoices.docx', `<w:p>${run('Wea')}${alternate(four, run('zz'))}${run('ther')}</w:p>`);
    // Five Choices: more than the check reads one by one, so the file is
    // reported (line 0) as well as any word it finds.
    const five = [
      ['a1', run('zz')],
      ['a2', run('zz')],
      ['a3', run('zz')],
      ['a4', run('zz')],
      ['wps', run('zz')],
    ];
    docx(root, 'fiveChoices.docx', `<w:p>${run('ok')}${alternate(five, run('zz'))}</w:p>`);
    docx(root, 'fiveAndWord.docx', `<w:p>${run('Wea')}${alternate(five, drawing)}${run('ther')}</w:p>`);
    const detail = scanWeatherAndStressDetailed(root);
    expect(found(detail)).toEqual([
      `${docEntry('fiveAndWord.docx')}:0`,
      `${docEntry('fiveAndWord.docx')}:1`,
      `${docEntry('fiveChoices.docx')}:0`,
      `${docEntry('fourChoices.docx')}:1`,
      `${docEntry('inChoice.docx')}:1`,
      `${docEntry('inFallback.docx')}:1`,
    ]);
    for (const v of detail.violations.filter(f => f.line === 0)) {
      expect(v.snippet).toMatch(/mc:AlternateContent has more than 4 Choices/);
    }
  });

  it('shows each mc:AlternateContent its own alternative, so letters split across groups shown differently are found', () => {
    const root = makeTree();
    // Two groups in one paragraph, one shown as its Fallback and the other as
    // its first Choice (a reader that shows the first group's Fallback but
    // the second's Choice): only that mix reads Weather. No reading that
    // shows every group the same way, nor the one that shows every
    // alternative, contains the word.
    docx(
      root,
      'fallbackThenChoice.docx',
      `<w:p>${run('We')}${alternate([['wps', run('xx')]], run('a'))}${alternate([['wps', run('ther')]], run('yy'))}</w:p>`,
    );
    // The other way round: the first group's Choice, the second's Fallback.
    docx(
      root,
      'choiceThenFallback.docx',
      `<w:p>${run('Wea')}${alternate([['wps', run('th')]], run('xx'))}${alternate([['wps', run('xx')]], run('er'))}</w:p>`,
    );
    // After an earlier paragraph with a group of its own, so the pair does
    // not start at the first group of the part.
    docx(
      root,
      'afterAnotherGroup.docx',
      `<w:p>${run('ok')}${alternate([['wps', drawing]], run('qq'))}</w:p><w:p>${run('Stre')}${alternate([['wps', run('xx')]], run('s'))}${alternate([['wps', run('s')]], run('yy'))}</w:p>`,
    );
    // Three groups shown Fallback, Choice, Fallback.
    docx(
      root,
      'threeGroups.docx',
      `<w:p>${run('W')}${alternate([['wps', run('xx')]], run('ea'))}${alternate([['wps', run('th')]], run('yy'))}${alternate([['wps', run('xx')]], run('er'))}</w:p>`,
    );
    // A second Choice of one group and the Fallback of the next.
    docx(
      root,
      'secondChoiceThenFallback.docx',
      `<w:p>${run('Wea')}${alternate(
        [
          ['x99', run('xx')],
          ['wps', run('th')],
        ],
        run('yy'),
      )}${alternate([['wps', run('xx')]], run('er'))}</w:p>`,
    );
    // Controls: the same groups where no mix reads the word.
    docx(
      root,
      'noMix.docx',
      `<w:p>${run('We')}${alternate([['wps', run('xx')]], run('xx'))}${alternate([['wps', run('ther')]], run('yy'))}</w:p>`,
    );
    docx(
      root,
      'separateParagraphs.docx',
      `<w:p>${run('We')}${alternate([['wps', run('xx')]], run('a'))}</w:p><w:p>${alternate([['wps', run('ther')]], run('yy'))}</w:p>`,
    );
    const detail = scanWeatherAndStressDetailed(root);
    expect(found(detail)).toEqual([
      `${docEntry('afterAnotherGroup.docx')}:2`,
      `${docEntry('choiceThenFallback.docx')}:1`,
      `${docEntry('fallbackThenChoice.docx')}:1`,
      `${docEntry('secondChoiceThenFallback.docx')}:1`,
      `${docEntry('threeGroups.docx')}:1`,
    ]);
  });
});
