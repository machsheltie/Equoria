/**
 * Hidden and unreadable text in office documents for
 * scripts/doctrine-checks/check-no-weather-or-stress.mjs (Equoria-9bi5e): a
 * banned word inside text a Word character style hides, ODF hidden text, or
 * white or 1-point text is searched like shown text; and a banned word whose
 * shown letters are split by such text (Wea<hidden>zz</hidden>ther, which a
 * reader sees as Weather) is found. Plants files in temporary trees outside
 * the repo, removed in afterEach.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from '@jest/globals';
import { scanWeatherAndStressDetailed } from '../../scripts/doctrine-checks/check-no-weather-or-stress.mjs';
import { makeZip } from './helpers/zipFixture.mjs';

const checkScript = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'scripts',
  'doctrine-checks',
  'check-no-weather-or-stress.mjs',
);
const tempRoots = [];

// Scans `root` in a child node process with a `heapMb` heap (spawnSync waits
// for it to exit). Returns its exit status, the scan's wall time, the child's
// peak resident memory and the detailed result.
function scanInChild(root, heapMb) {
  const code = [
    'const [scriptUrl, root] = process.argv.slice(1);',
    'const { scanWeatherAndStressDetailed } = await import(scriptUrl);',
    'const started = Date.now();',
    'const detail = scanWeatherAndStressDetailed(root);',
    'const ms = Date.now() - started;',
    'const peakBytes = process.resourceUsage().maxRSS * 1024;',
    'process.stdout.write(JSON.stringify({ ms, peakBytes, detail }));',
  ].join('\n');
  const result = spawnSync(
    process.execPath,
    [`--max-old-space-size=${heapMb}`, '--input-type=module', '-e', code, pathToFileURL(checkScript).href, root],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true },
  );
  const parsed = result.status === 0 ? JSON.parse(result.stdout) : null;
  return { status: result.status, stderr: result.stderr.slice(-2000), ...parsed };
}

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

const wordNs = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const contentTypes = {
  name: '[Content_Types].xml',
  data: '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
};
// A character style that hides its text, and a paragraph style that hides the
// text of its paragraphs (both in word/styles.xml, which the check does not
// resolve).
const wordStyles = {
  name: 'word/styles.xml',
  data:
    `<w:styles ${wordNs}>` +
    '<w:style w:type="character" w:styleId="Gone"><w:rPr><w:vanish/></w:rPr></w:style>' +
    '<w:style w:type="character" w:styleId="Strong"><w:rPr><w:b/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="HidePara"><w:rPr><w:vanish/></w:rPr></w:style>' +
    '</w:styles>',
};
const wordDoc = body => `<w:document ${wordNs}><w:body>${body}</w:body></w:document>`;
const run = (text, props = '') => `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}<w:t>${text}</w:t></w:r>`;
// "Wea" and "ther" shown, "zz" between them formatted with `middle`.
const splitWord = (middle, outer = '') => `<w:p>${run('Wea', outer)}${run('zz', middle)}${run('ther', outer)}</w:p>`;

function docx(root, rel, body) {
  writeBytes(
    root,
    `docs/features/${rel}`,
    makeZip([contentTypes, wordStyles, { name: 'word/document.xml', data: wordDoc(body) }]),
  );
}

const odfNs = [
  'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"',
  'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"',
  'xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"',
  'xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"',
].join(' ');
// An automatic text style named T1 with the given text properties.
const odfStyle = props =>
  `<style:style style:name="T1" style:family="text"><style:text-properties ${props}/></style:style>`;

function odt(root, rel, styles, body) {
  const content =
    `<office:document-content ${odfNs}><office:automatic-styles>${styles}</office:automatic-styles>` +
    `<office:body><office:text>${body}</office:text></office:body></office:document-content>`;
  writeBytes(
    root,
    `docs/features/${rel}`,
    makeZip([
      { name: 'mimetype', data: 'application/vnd.oasis.opendocument.text', stored: true },
      { name: 'content.xml', data: content },
    ]),
  );
}

describe('check-no-weather-or-stress: hidden and unreadable office text (Equoria-9bi5e)', () => {
  it('searches a banned word in hidden, white or 1-point text exactly like shown text', () => {
    // The check already finds these (no change was needed): hiding a whole
    // word never helps, because every reading includes hidden text.
    const root = makeTree();
    docx(root, 'styleHidden.docx', `<w:p>${run('weather', '<w:rStyle w:val="Gone"/>')}</w:p>`);
    docx(root, 'vanish.docx', `<w:p>${run('stress', '<w:vanish/>')}</w:p>`);
    docx(root, 'white.docx', `<w:p>${run('weather', '<w:color w:val="FFFFFF"/>')}</w:p>`);
    docx(root, 'tiny.docx', `<w:p>${run('stress', '<w:sz w:val="2"/><w:szCs w:val="2"/>')}</w:p>`);
    odt(
      root,
      'hiddenText.odt',
      '',
      '<text:p><text:hidden-text text:condition="ooow:1" text:string-value="calm">weather</text:hidden-text></text:p>',
    );
    odt(
      root,
      'displayNone.odt',
      odfStyle('text:display="none"'),
      '<text:p><text:span text:style-name="T1">stress</text:span></text:p>',
    );
    odt(
      root,
      'whiteOdf.odt',
      odfStyle('fo:color="#ffffff"'),
      '<text:p><text:span text:style-name="T1">weather</text:span></text:p>',
    );
    odt(
      root,
      'tinyOdf.odt',
      odfStyle('fo:font-size="1pt"'),
      '<text:p><text:span text:style-name="T1">stress</text:span></text:p>',
    );
    expect(found(scanWeatherAndStressDetailed(root))).toEqual([
      'docs/features/displayNone.odt!/content.xml:1',
      'docs/features/hiddenText.odt!/content.xml:1',
      'docs/features/styleHidden.docx!/word/document.xml:1',
      'docs/features/tiny.docx!/word/document.xml:1',
      'docs/features/tinyOdf.odt!/content.xml:1',
      'docs/features/vanish.docx!/word/document.xml:1',
      'docs/features/white.docx!/word/document.xml:1',
      'docs/features/whiteOdf.odt!/content.xml:1',
    ]);
  });

  it('finds a word whose shown letters are split by text a Word character or paragraph style hides', () => {
    const root = makeTree();
    // Plain letters around a run in the hiding character style.
    docx(root, 'styleSplit.docx', splitWord('<w:rStyle w:val="Gone"/>'));
    // The shown letters carry a style too.
    docx(root, 'bothStyled.docx', splitWord('<w:rStyle w:val="Gone"/>', '<w:rStyle w:val="Strong"/>'));
    // The paragraph style hides every run; the shown letters turn hiding off.
    docx(
      root,
      'paraHidden.docx',
      `<w:p><w:pPr><w:pStyle w:val="HidePara"/></w:pPr>${run('Str', '<w:vanish w:val="0"/>')}${run('zz')}${run('ess', '<w:vanish w:val="0"/>')}</w:p>`,
    );
    // Text that is still shown keeps the letters apart.
    docx(root, 'shownBold.docx', splitWord('<w:i/>', '<w:b/>'));
    docx(
      root,
      'twoParas.docx',
      `<w:p>${run('Wea')}</w:p><w:p>${run('zz', '<w:rStyle w:val="Gone"/>')}${run('ther')}</w:p>`,
    );
    expect(found(scanWeatherAndStressDetailed(root))).toEqual([
      'docs/features/bothStyled.docx!/word/document.xml:1',
      'docs/features/paraHidden.docx!/word/document.xml:1',
      'docs/features/styleSplit.docx!/word/document.xml:1',
    ]);
  });

  it('finds a word whose shown letters are split by white, 1-point, web-hidden or squeezed Word text', () => {
    const root = makeTree();
    docx(root, 'white.docx', splitWord('<w:color w:val="FFFFFF"/>'));
    docx(root, 'themeWhite.docx', splitWord('<w:color w:val="auto" w:themeColor="background1"/>'));
    docx(root, 'tiny.docx', splitWord('<w:sz w:val="2"/><w:szCs w:val="2"/>'));
    docx(root, 'webHidden.docx', splitWord('<w:webHidden/>'));
    docx(root, 'scaled.docx', splitWord('<w:w w:val="1"/>'));
    // The shown letters are coloured or sized as well.
    docx(root, 'whiteOnBlack.docx', splitWord('<w:color w:val="FFFFFF"/>', '<w:color w:val="000000"/>'));
    docx(root, 'tinyInLarge.docx', splitWord('<w:sz w:val="1"/>', '<w:sz w:val="28"/>'));
    // A dark middle run is shown; its letters keep the word apart when the
    // shown letters are formatted the same way.
    docx(root, 'darkMiddle.docx', splitWord('<w:color w:val="000000"/>', '<w:color w:val="000000"/>'));
    expect(found(scanWeatherAndStressDetailed(root))).toEqual([
      'docs/features/scaled.docx!/word/document.xml:1',
      'docs/features/themeWhite.docx!/word/document.xml:1',
      'docs/features/tiny.docx!/word/document.xml:1',
      'docs/features/tinyInLarge.docx!/word/document.xml:1',
      'docs/features/webHidden.docx!/word/document.xml:1',
      'docs/features/white.docx!/word/document.xml:1',
      'docs/features/whiteOnBlack.docx!/word/document.xml:1',
    ]);
  });

  it('finds a word whose shown letters are split by moved-away text, a hidden break, a text box or a hidden paragraph mark', () => {
    const root = makeTree();
    docx(
      root,
      'moveFrom.docx',
      `<w:p>${run('Wea')}<w:moveFrom w:id="1" w:author="a">${run('zz')}</w:moveFrom>${run('ther')}</w:p>`,
    );
    docx(
      root,
      'hiddenBreak.docx',
      `<w:p>${run('Wea')}<w:r><w:rPr><w:vanish/></w:rPr><w:br/></w:r>${run('ther')}</w:p>`,
    );
    docx(
      root,
      'textBox.docx',
      `<w:p>${run('Str')}<w:r><w:pict><v:shape xmlns:v="urn:schemas-microsoft-com:vml"><v:textbox><w:txbxContent><w:p>${run('zz')}</w:p></w:txbxContent></v:textbox></v:shape></w:pict></w:r>${run('ess')}</w:p>`,
    );
    // Word shows a paragraph whose mark is hidden run into the next one.
    docx(
      root,
      'hiddenMark.docx',
      `<w:p><w:pPr><w:rPr><w:vanish/></w:rPr></w:pPr>${run('Wea')}</w:p><w:p>${run('ther')}</w:p>`,
    );
    expect(found(scanWeatherAndStressDetailed(root))).toEqual([
      'docs/features/hiddenBreak.docx!/word/document.xml:1',
      'docs/features/hiddenMark.docx!/word/document.xml:1',
      'docs/features/moveFrom.docx!/word/document.xml:1',
      'docs/features/textBox.docx!/word/document.xml:1',
    ]);
  });

  it('finds a word whose shown letters are split by ODF hidden text, a hidden, white or 1-point style, or a comment', () => {
    const root = makeTree();
    const spanSplit = '<text:p>Wea<text:span text:style-name="T1">zz</text:span>ther</text:p>';
    odt(
      root,
      'hiddenText.odt',
      '',
      '<text:p>Wea<text:hidden-text text:condition="ooow:1" text:string-value="zz">zz</text:hidden-text>ther</text:p>',
    );
    odt(root, 'displayNone.odt', odfStyle('text:display="none"'), spanSplit);
    odt(root, 'white.odt', odfStyle('fo:color="#ffffff"'), spanSplit);
    odt(root, 'tiny.odt', odfStyle('fo:font-size="1pt"'), spanSplit);
    // A style the part does not define (it may be in styles.xml) may hide too.
    odt(root, 'unknownStyle.odt', '', spanSplit);
    // The shown letters are in a readable span of their own.
    odt(
      root,
      'styledLetters.odt',
      `${odfStyle('fo:color="#ffffff"')}<style:style style:name="T2" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style>`,
      '<text:p><text:span text:style-name="T2">Str</text:span><text:span text:style-name="T1">zz</text:span>ess</text:p>',
    );
    odt(
      root,
      'annotation.odt',
      '',
      '<text:p>Str<office:annotation><text:p>zz</text:p></office:annotation>ess</text:p>',
    );
    // Shown text keeps the letters apart: a span without a style, and spaces
    // around a shown bold span.
    odt(root, 'plain.odt', '', '<text:p>Wea<text:span>zz</text:span>ther</text:p>');
    odt(
      root,
      'spaced.odt',
      odfStyle('fo:font-weight="bold"'),
      '<text:p>Wea <text:span text:style-name="T1">zz</text:span> ther</text:p>',
    );
    expect(found(scanWeatherAndStressDetailed(root))).toEqual([
      'docs/features/annotation.odt!/content.xml:1',
      'docs/features/displayNone.odt!/content.xml:1',
      'docs/features/hiddenText.odt!/content.xml:1',
      'docs/features/styledLetters.odt!/content.xml:1',
      'docs/features/tiny.odt!/content.xml:1',
      'docs/features/unknownStyle.odt!/content.xml:1',
      'docs/features/white.odt!/content.xml:1',
    ]);
  });

  it('finds a PowerPoint word whose shown letters are split by 1-point text', () => {
    const root = makeTree();
    const ns = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"';
    const slide = middle =>
      `<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" ${ns}><a:p>` +
      '<a:r><a:rPr lang="en-US"/><a:t>Wea</a:t></a:r>' +
      `<a:r><a:rPr lang="en-US"${middle}/><a:t>zz</a:t></a:r>` +
      '<a:r><a:rPr lang="en-US"/><a:t>ther</a:t></a:r></a:p></p:sld>';
    const pptx = (rel, middle) =>
      writeBytes(
        root,
        `docs/features/${rel}`,
        makeZip([contentTypes, { name: 'ppt/slides/slide1.xml', data: slide(middle) }]),
      );
    pptx('tiny.pptx', ' sz="100"');
    pptx('same.pptx', '');
    expect(found(scanWeatherAndStressDetailed(root))).toEqual(['docs/features/tiny.pptx!/ppt/slides/slide1.xml:1']);
  });

  // Review-1 findings (Equoria-9bi5e round 2).
  const pptNs =
    'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" ' +
    'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"';
  function pptx(root, rel, runs) {
    const slide = `<p:sld ${pptNs}><p:cSld><p:spTree><p:sp><p:txBody><a:p>${runs}</a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`;
    writeBytes(root, `docs/features/${rel}`, makeZip([contentTypes, { name: 'ppt/slides/slide1.xml', data: slide }]));
  }
  const aRun = (text, rPr) => `<a:r>${rPr}<a:t>${text}</a:t></a:r>`;
  const sheetNs = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  function xlsx(root, rel, runs) {
    const strings = `<sst ${sheetNs} count="1" uniqueCount="1"><si>${runs}</si></sst>`;
    writeBytes(root, `docs/features/${rel}`, makeZip([contentTypes, { name: 'xl/sharedStrings.xml', data: strings }]));
  }
  const sRun = (text, props) => `<r><rPr>${props}</rPr><t>${text}</t></r>`;

  it('searches a size, scale or run property value with a long run of whitespace in linear time', () => {
    const root = makeTree();
    const spaces = ' '.repeat(256 * 1024);
    // An ODF size with whitespace inside it is unreadable: it may hide its text.
    odt(
      root,
      'longSize.odt',
      odfStyle(
        `fo:font-size="1${spaces}!" style:font-size-rel="1${spaces}!" style:text-scale="1${spaces}!" style:text-position="super 1${spaces}!"`,
      ),
      '<text:p>Wea<text:span text:style-name="T1">zz</text:span>ther</text:p>',
    );
    pptx(
      root,
      'longProps.pptx',
      aRun('Wea', `<a:rPr lang="en-US"${spaces}dirty="0"/>`) +
        aRun('zz', `<a:rPr${spaces}sz="100"${spaces}/>`) +
        aRun('ther', `<a:rPr ${spaces}x${spaces}lang="en-US"/>`),
    );
    xlsx(
      root,
      'longProps.xlsx',
      sRun('Str', `<sz val="11"${spaces}/>`) +
        sRun('zz', `<sz${spaces}val="1"/>`) +
        sRun('ess', `<sz val="11"/><family${spaces}val="2"/>`),
    );
    const started = process.hrtime.bigint();
    const detail = scanWeatherAndStressDetailed(root);
    const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
    expect(elapsedMs).toBeLessThan(1000);
    expect(found(detail)).toEqual([
      'docs/features/longProps.pptx!/ppt/slides/slide1.xml:1',
      'docs/features/longProps.xlsx!/xl/sharedStrings.xml:1',
      'docs/features/longSize.odt!/content.xml:1',
    ]);
  });

  it('finds a PowerPoint word split by tiny, unfilled, white or transparent text when the shown runs differ only in ways a reader cannot see', () => {
    const root = makeTree();
    // The shown runs differ in dirty, err, lang, attribute order and spacing.
    const first = '<a:rPr lang="en-US"/>';
    const last = [
      '<a:rPr lang="en-US" dirty="0"/>',
      '<a:rPr  lang="en-GB" err="1"/>',
      '<a:rPr dirty="0" lang="en-US"/>',
    ];
    const middles = {
      tiny: '<a:rPr lang="en-US" sz="100"/>',
      noFill: '<a:rPr lang="en-US"><a:noFill/></a:rPr>',
      white: '<a:rPr lang="en-US"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:rPr>',
      background: '<a:rPr lang="en-US"><a:solidFill><a:schemeClr val="bg1"/></a:solidFill></a:rPr>',
      transparent:
        '<a:rPr lang="en-US"><a:solidFill><a:srgbClr val="000000"><a:alpha val="0"/></a:srgbClr></a:solidFill></a:rPr>',
    };
    for (const [name, middle] of Object.entries(middles)) {
      last.forEach((end, i) =>
        pptx(root, `${name}${i}.pptx`, aRun('Wea', first) + aRun('zz', middle) + aRun('ther', end)),
      );
    }
    // A slide number field in 1-point text.
    pptx(
      root,
      'tinyField.pptx',
      `${aRun('Wea', first)}<a:fld id="{00000000-0000-0000-0000-000000000001}" type="slidenum">` +
        `<a:rPr lang="en-US" sz="100"/><a:t>zz</a:t></a:fld>${aRun('ther', last[0])}`,
    );
    // Shown text keeps the letters apart: a bold middle, and a dark one.
    pptx(root, 'bold.pptx', aRun('Wea', first) + aRun('zz', '<a:rPr lang="en-GB" b="1"/>') + aRun('ther', last[0]));
    pptx(
      root,
      'dark.pptx',
      aRun('Wea', first) +
        aRun('zz', '<a:rPr lang="en-US"><a:solidFill><a:srgbClr val="000000"/></a:solidFill></a:rPr>') +
        aRun('ther', '<a:rPr lang="en-US"><a:solidFill><a:srgbClr val="000000"/></a:solidFill></a:rPr>'),
    );
    const expected = Object.keys(middles)
      .flatMap(name => last.map((_, i) => `docs/features/${name}${i}.pptx!/ppt/slides/slide1.xml:1`))
      .concat('docs/features/tinyField.pptx!/ppt/slides/slide1.xml:1')
      .sort();
    expect(found(scanWeatherAndStressDetailed(root))).toEqual(expected);
  });

  it('finds an Excel word split by tiny or white text when the shown runs carry different font details', () => {
    const root = makeTree();
    const first = '<sz val="11"/>';
    const last = '<sz val="11"/><family val="2"/>';
    xlsx(root, 'tiny.xlsx', sRun('Wea', first) + sRun('zz', '<sz val="1"/>') + sRun('ther', last));
    xlsx(
      root,
      'white.xlsx',
      sRun('Str', first) + sRun('zz', '<sz val="11"/><color rgb="FFFFFFFF"/>') + sRun('ess', last),
    );
    xlsx(root, 'theme.xlsx', sRun('Wea', first) + sRun('zz', '<sz val="11"/><color theme="0"/>') + sRun('ther', last));
    // Shown text keeps the letters apart.
    xlsx(
      root,
      'bold.xlsx',
      sRun('Wea', first) + sRun('zz', '<b/><i/><sz val="11"/><scheme val="minor"/>') + sRun('ther', last),
    );
    expect(found(scanWeatherAndStressDetailed(root))).toEqual([
      'docs/features/theme.xlsx!/xl/sharedStrings.xml:1',
      'docs/features/tiny.xlsx!/xl/sharedStrings.xml:1',
      'docs/features/white.xlsx!/xl/sharedStrings.xml:1',
    ]);
  });

  it('finds an ODF word split by text a relative font size shrinks', () => {
    const root = makeTree();
    const bold =
      '<style:style style:name="T2" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style>';
    const split =
      '<text:p>Wea<text:span text:style-name="T1">zz</text:span><text:span text:style-name="T2">ther</text:span></text:p>';
    odt(root, 'smaller.odt', odfStyle('style:font-size-rel="-11pt"') + bold, split);
    odt(root, 'smallerAsian.odt', odfStyle('style:font-size-rel-asian="-11pt"') + bold, split);
    odt(root, 'unreadable.odt', odfStyle('style:font-size-rel="small"') + bold, split);
    // A larger relative size is readable.
    odt(root, 'larger.odt', odfStyle('style:font-size-rel="2pt"') + bold, split);
    expect(found(scanWeatherAndStressDetailed(root))).toEqual([
      'docs/features/smaller.odt!/content.xml:1',
      'docs/features/smallerAsian.odt!/content.xml:1',
      'docs/features/unreadable.odt!/content.xml:1',
    ]);
  });

  it('finds an ODF word whose shown spans sit in a paragraph whose style hides its own text', () => {
    const root = makeTree();
    // The spans show their text again (and colour it black).
    const spans =
      '<style:style style:name="T1" style:family="text"><style:text-properties text:display="true" fo:color="#000000"/></style:style>' +
      '<style:style style:name="T2" style:family="text"><style:text-properties text:display="true" fo:color="#000000" fo:font-weight="bold"/></style:style>';
    const split =
      '<text:p text:style-name="P1"><text:span text:style-name="T1">Wea</text:span>zz<text:span text:style-name="T2">ther</text:span></text:p>';
    const paragraph = props =>
      `<style:style style:name="P1" style:family="paragraph" style:parent-style-name="Standard"><style:text-properties ${props}/></style:style>`;
    odt(root, 'displayNone.odt', paragraph('text:display="none"') + spans, split);
    odt(root, 'white.odt', paragraph('fo:color="#ffffff"') + spans, split);
    // The hiding comes from a parent paragraph style in the same part.
    odt(
      root,
      'parent.odt',
      '<style:style style:name="P0" style:family="paragraph"><style:text-properties text:display="none"/></style:style>' +
        `<style:style style:name="P1" style:family="paragraph" style:parent-style-name="P0"/>${spans}`,
      split,
    );
    // A paragraph style that shows its text keeps the letters apart.
    odt(root, 'shown.odt', paragraph('fo:font-weight="bold"') + spans, split);
    expect(found(scanWeatherAndStressDetailed(root))).toEqual([
      'docs/features/displayNone.odt!/content.xml:1',
      'docs/features/parent.odt!/content.xml:1',
      'docs/features/white.odt!/content.xml:1',
    ]);
  });

  // Review-2 findings (Equoria-9bi5e round 3).
  it('keeps run formatting bounded: two runs of 16k properties each scan fast in a 256 MB heap, are reported, and other files still report', () => {
    const root = makeTree();
    const many = (property, count) => `${property}t`.repeat(count);
    const pptRun = count => `<a:r><a:rPr>${many('<a:latin typeface="A"/>', count)}</a:rPr><a:t>x</a:t></a:r>`;
    const wordRun = count => `<w:r><w:rPr>${many('<w:shd w:fill="1"/>', count)}</w:rPr><w:t>x</w:t></w:r>`;
    pptx(root, 'manyProps.pptx', pptRun(16 * 1024) + pptRun(16 * 1024));
    docx(root, 'manyProps.docx', `<w:p>${wordRun(16 * 1024)}${wordRun(16 * 1024)}</w:p>`);
    // Runs with ordinary numbers of properties are not reported.
    pptx(root, 'fewProps.pptx', pptRun(100) + pptRun(100));
    docx(root, 'fewProps.docx', `<w:p>${wordRun(100)}${wordRun(100)}</w:p>`);
    writeBytes(root, 'docs/features/z.md', 'weather\n');
    const child = scanInChild(root, 256);
    expect(child.stderr).toBe('');
    expect(child.status).toBe(0);
    expect(child.ms).toBeLessThan(2000);
    expect(child.peakBytes).toBeLessThan(512 * 1024 * 1024);
    expect(found(child.detail)).toEqual([
      'docs/features/manyProps.docx!/word/document.xml:0',
      'docs/features/manyProps.pptx!/ppt/slides/slide1.xml:0',
      'docs/features/z.md:1',
    ]);
    for (const v of child.detail.violations.filter(f => f.line === 0)) {
      expect(v.snippet).toMatch(/more than 256 formatting properties/);
    }
  });

  it('reads PowerPoint, Excel, Word and ODF run size and colour from whole attributes, trimmed and as numbers, and fails closed on a value it cannot read', () => {
    const root = makeTree();
    // The shown runs differ in size, so they are never one formatting group.
    const first = '<a:rPr lang="en-US" sz="1200"/>';
    const last = '<a:rPr lang="en-US" sz="1400"/>';
    const filled = colour => `<a:rPr lang="en-US" sz="1200"><a:solidFill>${colour}</a:solidFill></a:rPr>`;
    const pptMiddles = {
      decoyLang: '<a:rPr lang=\' sz="1200"\' sz="100"/>',
      decoyAltLang: '<a:rPr altLang=\' sz="1200"\' sz="100"/>',
      paddedBg1: filled('<a:schemeClr val=" bg1"/>'),
      bg1Padded: filled('<a:schemeClr val="bg1 "/>'),
      paddedWhite: filled('<a:srgbClr val=" FFFFFF"/>'),
      unreadableRgb: filled('<a:srgbClr val="FFFFFZ"/>'),
      unknownScheme: filled('<a:schemeClr val="nope"/>'),
      percentWhite: filled('<a:scrgbClr r="100%" g="100%" b="100%"/>'),
      unreadableSize: '<a:rPr lang="en-US" sz="12pt"/>',
    };
    for (const [name, middle] of Object.entries(pptMiddles)) {
      pptx(root, `${name}.pptx`, aRun('Wea', first) + aRun('zz', middle) + aRun('ther', last));
    }
    // Readable colours keep the letters apart.
    pptx(
      root,
      'paddedDark.pptx',
      aRun('Wea', first) + aRun('zz', filled('<a:schemeClr val=" tx1 "/>')) + aRun('ther', last),
    );
    pptx(
      root,
      'percentGrey.pptx',
      aRun('Wea', first) + aRun('zz', filled('<a:scrgbClr r="20%" g="20%" b="20%"/>')) + aRun('ther', last),
    );
    const sFirst = '<sz val="11"/>';
    const sLast = '<sz val="12"/>';
    const sheetMiddles = {
      theme00: '<sz val="11"/><color theme="00"/>',
      paddedTheme: '<sz val="11"/><color theme=" 0"/>',
      indexed09: '<sz val="11"/><color indexed="09"/>',
      paddedRgb: '<sz val="11"/><color rgb=" FFFFFFFF"/>',
      unreadableTheme: '<sz val="11"/><color theme="x"/>',
      decoySize: '<sz x=\' val="11"\' val="1"/>',
    };
    for (const [name, middle] of Object.entries(sheetMiddles)) {
      xlsx(root, `${name}.xlsx`, sRun('Wea', sFirst) + sRun('zz', middle) + sRun('ther', sLast));
    }
    xlsx(
      root,
      'theme01.xlsx',
      sRun('Wea', sFirst) + sRun('zz', '<sz val="11"/><color theme="01"/>') + sRun('ther', sLast),
    );
    xlsx(
      root,
      'indexed08.xlsx',
      sRun('Wea', sFirst) + sRun('zz', '<sz val="11"/><color indexed="08"/>') + sRun('ther', sLast),
    );
    // Word and ODF colours are read the same way.
    const wordSplit = middle =>
      `<w:p>${run('Wea', '<w:sz w:val="24"/>')}${run('zz', middle)}${run('ther', '<w:sz w:val="28"/>')}</w:p>`;
    docx(root, 'paddedWhite.docx', wordSplit('<w:color w:val=" FFFFFF"/>'));
    docx(root, 'auto.docx', wordSplit('<w:color w:val="auto"/>'));
    const odfSplit =
      '<text:p><text:span text:style-name="T3">Wea</text:span><text:span text:style-name="T1">zz</text:span>' +
      '<text:span text:style-name="T2">ther</text:span></text:p>';
    const odfShown =
      '<style:style style:name="T2" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style>' +
      '<style:style style:name="T3" style:family="text"><style:text-properties fo:font-style="italic"/></style:style>';
    odt(root, 'paddedWhite.odt', odfStyle('fo:color=" #ffffff"') + odfShown, odfSplit);
    odt(
      root,
      'decoyColour.odt',
      odfStyle('style:font-name=\' fo:color="#000000"\' fo:color="#ffffff"') + odfShown,
      odfSplit,
    );
    odt(root, 'dark.odt', odfStyle('fo:color="#000000"') + odfShown, odfSplit);
    const expected = [
      ...Object.keys(pptMiddles).map(name => `docs/features/${name}.pptx!/ppt/slides/slide1.xml:1`),
      ...Object.keys(sheetMiddles).map(name => `docs/features/${name}.xlsx!/xl/sharedStrings.xml:1`),
      'docs/features/paddedWhite.docx!/word/document.xml:1',
      'docs/features/paddedWhite.odt!/content.xml:1',
      'docs/features/decoyColour.odt!/content.xml:1',
    ].sort();
    expect(found(scanWeatherAndStressDetailed(root))).toEqual(expected);
  });

  it('counts a slightly smaller ODF relative size as shown, so shown letters around shrunken text still join', () => {
    const root = makeTree();
    const style = (name, props) =>
      `<style:style style:name="${name}" style:family="text"><style:text-properties ${props}/></style:style>`;
    const split =
      '<text:p><text:span text:style-name="T3">Wea</text:span><text:span text:style-name="T1">zz</text:span>' +
      '<text:span text:style-name="T2">ther</text:span></text:p>';
    const italic = style('T3', 'fo:font-style="italic"');
    odt(
      root,
      'slightlySmaller.odt',
      style('T1', 'style:font-size-rel="-11pt"') +
        style('T2', 'style:font-size-rel="-1pt" fo:font-weight="bold"') +
        italic,
      split,
    );
    odt(
      root,
      'atThreshold.odt',
      style('T1', 'style:font-size-rel="-8pt"') +
        style('T2', 'style:font-size-rel="-1pt" fo:font-weight="bold"') +
        italic,
      split,
    );
    // Every span is readable: the letters stay apart.
    odt(
      root,
      'allShown.odt',
      style('T1', 'style:font-size-rel="-1pt"') +
        style('T2', 'style:font-size-rel="-1pt" fo:font-weight="bold"') +
        italic,
      split,
    );
    expect(found(scanWeatherAndStressDetailed(root))).toEqual([
      'docs/features/atThreshold.odt!/content.xml:1',
      'docs/features/slightlySmaller.odt!/content.xml:1',
    ]);
  });

  // Equoria-wg8tu: memory per paragraph in the grouped reading, and ODF
  // relative sizes judged against a base size defined in the part.
  it('keeps the grouped reading small when every text piece of a paragraph, or every run of a part, is formatted differently, and reports such a file', () => {
    const root = makeTree();
    // 4,000 runs of 255 properties, each followed by a letter; every run
    // starts with its own size, so every letter is formatted differently.
    const run = i => `<a:r><a:rPr sz="${1200 + i}">${'<x/>t'.repeat(255)}</a:rPr><a:t>x</a:t></a:r>`;
    const runs = Array.from({ length: 4000 }, (_, i) => run(i));
    // All in one paragraph, then each in its own paragraph.
    pptx(root, 'onePara.pptx', runs.join(''));
    const slide = `<p:sld ${pptNs}><p:cSld><p:spTree><p:sp><p:txBody>${runs.map(r => `<a:p>${r}</a:p>`).join('')}</p:txBody></p:sp></p:spTree></p:cSld></p:sld>`;
    writeBytes(
      root,
      'docs/features/manyParas.pptx',
      makeZip([contentTypes, { name: 'ppt/slides/slide1.xml', data: slide }]),
    );
    // Ordinary formatting changes are not reported: 2,000 runs alternating
    // bold and italic in one paragraph, and 2,000 paragraphs whose runs each
    // carry their own size.
    const twoFormats = Array.from({ length: 2000 }, (_, i) => aRun('ab', i % 2 ? '<a:rPr b="1"/>' : '<a:rPr i="1"/>'));
    pptx(root, 'alternating.pptx', twoFormats.join(''));
    const sizes = Array.from({ length: 2000 }, (_, i) => `<a:p>${aRun('ab', `<a:rPr sz="${1200 + i}"/>`)}</a:p>`);
    writeBytes(
      root,
      'docs/features/manySizes.pptx',
      makeZip([
        contentTypes,
        {
          name: 'ppt/slides/slide1.xml',
          data: `<p:sld ${pptNs}><p:cSld><p:spTree><p:sp><p:txBody>${sizes.join('')}</p:txBody></p:sp></p:spTree></p:cSld></p:sld>`,
        },
      ]),
    );
    writeBytes(root, 'docs/features/z.md', 'weather\n');
    const child = scanInChild(root, 192);
    expect(child.stderr).toBe('');
    expect(child.status).toBe(0);
    expect(child.peakBytes).toBeLessThan(384 * 1024 * 1024);
    expect(found(child.detail)).toEqual([
      'docs/features/manyParas.pptx!/ppt/slides/slide1.xml:0',
      'docs/features/onePara.pptx!/ppt/slides/slide1.xml:0',
      'docs/features/z.md:1',
    ]);
    const snippet = file => child.detail.violations.find(v => v.file.startsWith(file)).snippet;
    expect(snippet('docs/features/onePara.pptx')).toMatch(
      /paragraph has more than 65536 differently formatted text pieces/,
    );
    expect(snippet('docs/features/manyParas.pptx')).toMatch(/more than 262144 distinct run formattings/);
  });

  it('judges an ODF relative or percentage size against a base size defined in the part, and keeps the -8 pt rule where the base is unknown', () => {
    const root = makeTree();
    const style = (name, props, family = 'text', parent = null) =>
      `<style:style style:name="${name}" style:family="${family}"${parent ? ` style:parent-style-name="${parent}"` : ''}>` +
      `<style:text-properties ${props}/></style:style>`;
    const para = (name, props, parent = 'Standard') => style(name, props, 'paragraph', parent);
    // Shown spans that differ in formatting (and set no size), so the grouped
    // reading cannot join them.
    const outer = style('T3', 'fo:font-style="italic"') + style('T2', 'fo:font-weight="bold"');
    const split = (paraStyle, middle = '<text:span text:style-name="T1">zz</text:span>') =>
      `<text:p text:style-name="${paraStyle}"><text:span text:style-name="T3">Wea</text:span>${middle}` +
      '<text:span text:style-name="T2">ther</text:span></text:p>';
    // A 6 pt paragraph style: 3 pt and 3.6 pt text in it.
    odt(
      root,
      'relOnSix.odt',
      para('P1', 'fo:font-size="6pt"') + style('T1', 'style:font-size-rel="-3pt"') + outer,
      split('P1'),
    );
    odt(
      root,
      'percentOnSix.odt',
      para('P1', 'fo:font-size="6pt"') + style('T1', 'fo:font-size="60%"') + outer,
      split('P1'),
    );
    odt(
      root,
      'asianOnSix.odt',
      para('P1', 'style:font-size-asian="6pt"') + style('T1', 'style:font-size-rel-asian="-3pt"') + outer,
      split('P1'),
    );
    // The base comes from a parent style defined in the part.
    odt(
      root,
      'textParent.odt',
      para('P1', 'fo:font-weight="normal"') +
        style('T0', 'fo:font-size="6pt"') +
        style('T1', 'style:font-size-rel="-3pt"', 'text', 'T0') +
        outer,
      split('P1'),
    );
    // A paragraph style at 60% of a 6 pt parent: its own text (zz) is 3.6 pt;
    // the spans around it set a readable size.
    const bigOuter =
      style('T3', 'fo:font-style="italic" fo:font-size="12pt"') +
      style('T2', 'fo:font-weight="bold" fo:font-size="12pt"');
    odt(
      root,
      'paraParent.odt',
      para('P0', 'fo:font-size="6pt"') + para('P1', 'fo:font-size="60%"', 'P0') + bigOuter,
      split('P1', 'zz'),
    );
    // A 6 pt span around a 3 pt one.
    odt(
      root,
      'nested.odt',
      para('P1', 'fo:font-weight="normal"') +
        style('T5', 'fo:font-size="6pt"') +
        style('T1', 'style:font-size-rel="-3pt"') +
        outer,
      split('P1', '<text:span text:style-name="T5"><text:span text:style-name="T1">zz</text:span></text:span>'),
    );
    // Readable results stay apart: 9 pt, 5 pt and 4.2 pt.
    odt(
      root,
      'relOnTwelve.odt',
      para('P1', 'fo:font-size="12pt"') + style('T1', 'style:font-size-rel="-3pt"') + outer,
      split('P1'),
    );
    odt(
      root,
      'slightlyOnSix.odt',
      para('P1', 'fo:font-size="6pt"') + style('T1', 'style:font-size-rel="-1pt"') + outer,
      split('P1'),
    );
    odt(
      root,
      'seventyOnSix.odt',
      para('P1', 'fo:font-size="6pt"') + style('T1', 'fo:font-size="70%"') + outer,
      split('P1'),
    );
    // Unknown base (the paragraph style's size lives in styles.xml): today's
    // rule, so -3 pt and 60% are readable and -8 pt is not.
    odt(
      root,
      'relUnknown.odt',
      para('P1', 'fo:font-weight="normal"') + style('T1', 'style:font-size-rel="-3pt"') + outer,
      split('P1'),
    );
    odt(
      root,
      'percentUnknown.odt',
      para('P1', 'fo:font-weight="normal"') + style('T1', 'fo:font-size="60%"') + outer,
      split('P1'),
    );
    odt(
      root,
      'eightUnknown.odt',
      para('P1', 'fo:font-weight="normal"') + style('T1', 'style:font-size-rel="-8pt"') + outer,
      split('P1'),
    );
    expect(found(scanWeatherAndStressDetailed(root))).toEqual([
      'docs/features/asianOnSix.odt!/content.xml:1',
      'docs/features/eightUnknown.odt!/content.xml:1',
      'docs/features/nested.odt!/content.xml:1',
      'docs/features/paraParent.odt!/content.xml:1',
      'docs/features/percentOnSix.odt!/content.xml:1',
      'docs/features/relOnSix.odt!/content.xml:1',
      'docs/features/textParent.odt!/content.xml:1',
    ]);
  });
});
