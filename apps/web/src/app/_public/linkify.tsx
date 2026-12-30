import { Fragment, type ReactNode } from 'react'
import { jpLines } from '../_ui/jp-lines'
import { splitLinks } from './linkify-core'
import type { Block, LegalDocument, Paragraph } from './legal'

/** URL の中で折ってよい位置。「/」の後(「://」の 2 本と末尾は除く)。無いと、URL の直後の「)」や「,」だけが次の行に落ちる。 */
const URL_BREAK = /(?<=[^:/]\/)(?!$)/

/** URL を、折ってよい位置に `<wbr />` を足して出す(字は変えない)。 */
export function UrlText({ url }: { url: string }) {
  return url.split(URL_BREAK).map((piece, n) => <Fragment key={n}>{n > 0 && <wbr />}{piece}</Fragment>)
}

/** 幅 320 の 1 行に入る URL(「https://harema.app/privacy」など)は、途中で折らない。 */
const SHORT_URL = 30
/** URL のすぐ前の始めかっこと、すぐ後の閉じかっこ・句読点。 */
const openOf = (text = '') => /[「『（(]*$/.exec(text)?.[0] ?? ''
const closeOf = (text = '') => /^(?: ?・|[、。，．,.」』）)])*/.exec(text)?.[0] ?? ''

/**
 * 規約・ポリシーのリンク。`open`・`close`(URL のすぐ前の「(」と、すぐ後の「)、」など)と URL の間には折ってよい位置を置かず、かっこと句読点だけが別の行に離れないようにする。
 * 長い URL は「/」の後で折れ、最後の区切りの後だけを折らない塊(.nw)にする。前後では行を替えてよい。
 * 最後の区切りの後が 37 字(今の文の最長。幅 320 の 1 行に入る長さ)より長い URL は、右が切れないよう、塊にしない。
 */
function LinkText({ url, open = '', close = '' }: { url: string; open?: string; close?: string }) {
  const pieces = url.length <= SHORT_URL ? [url] : url.split(URL_BREAK)
  const last = pieces[pieces.length - 1] ?? ''
  return <><wbr />{open}<a href={url} target="_blank" rel="noopener">{pieces.slice(0, -1).map((piece, n) => <Fragment key={n}>{piece}<wbr /></Fragment>)}<span className={last.length <= 37 ? 'nw' : undefined}>{last}</span></a>{close !== '' && <span className="nw">{close}</span>}<wbr /></>
}

/** 和文の行を替えてよい位置: 読点・句点・中黒などの後、かっこの前、数字に接しない空白。閉じかっこと空白の後は、助詞が行の頭に来ないよう、平仮名の前では替えない。 */
const JA_BREAK = /(?<=[、。・：；！？])(?![、。・：；！？」』）)])|(?<=[」』）)])(?![、。・：；！？」』）)\p{sc=Hiragana}])|(?<=[^「『（(\s])(?=[「『（(])|(?<=[^\d\s])(?= [^\d\s\p{sc=Hiragana}])|(?<=[^\d] )(?=[^\d\s\p{sc=Hiragana}])/u
/** 行より長い塊の中で折ってよい位置: 助詞や活用の終わりの平仮名と中黒の後で、漢字・片仮名・英数字・始めかっこが始まる所と、数字に接しない空白。語の途中では折らない。 */
const JA_CHUNK = /(?<=[をにはがのとでもへやてばるらたいなくうす・])(?=[\p{sc=Han}\p{sc=Katakana}A-Za-z0-9「『（(])|(?<=[^\d\s])(?= [^\d\s])|(?<=[^\d] )(?=[^\d\s])/u
/** この幅(全角の字の数)以下の塊は折らない。幅 320 の箇条の中の 1 行(15.6 字)より短くする。 */
const SHORT_EM = 13
const widthEm = (text: string) => [...text].reduce((sum, ch) => sum + (ch.charCodeAt(0) < 256 ? 0.55 : 1), 0)

/** `at` の位置だけで折れるようにする(字は変えない)。短い塊は 1 つの .fit、長い塊は `long` で描く。前後の空白は塊の外に出す(塊の中の行末の空白は描かれないため)。
   折らない塊(.nw)に空白や折れる塊を入れると、WebKit が字を 2 回描く事がある。だから短い塊も .fit(inline-block)にする。 */
function split(text: string, at: RegExp, long: (body: string) => ReactNode) {
  return text.split(at).map((unit, n) => {
    const [, lead = '', body = '', trail = ''] = /^(\s*)([\s\S]*?)(\s*)$/.exec(unit) ?? []
    return <Fragment key={n}>{n > 0 && <wbr />}{lead}{body !== '' && (widthEm(body) <= SHORT_EM ? <span className="fit">{body}</span> : long(body))}{trail}</Fragment>
  })
}

/** 1 つの句を、語の途中で折れない塊に分ける。 */
function JaChunks({ text }: { text: string }) {
  return split(text, JA_CHUNK, (body) => <span className="fit">{body}</span>)
}

/**
 * 和文を、行を替えてよい塊に分ける。長い塊(.run)は、行より長い時だけ中で折る。
 * `keep-all` のまま行より長い塊を置くと、字の境目で無理に折れて「、」「。」だけが次の行に落ちるため。
 */
function JaRuns({ text }: { text: string }) {
  return split(text, JA_BREAK, (body) => <span className="run"><JaChunks text={body} /></span>)
}

export function Linkify({ text, lang }: { text: string; lang: 'ja' | 'en' }) {
  const parts = splitLinks(text)
  return parts.map((part, index) => {
    const prev = parts[index - 1]
    const next = parts[index + 1]
    if (part.kind === 'url') return <LinkText key={index} url={part.value} open={openOf(prev?.value)} close={closeOf(next?.value)} />
    const rest = part.value.slice(prev ? closeOf(part.value).length : 0, next ? part.value.length - openOf(part.value).length : undefined)
    return <span key={index}>{lang === 'ja' ? <JaRuns text={rest} /> : rest}</span>
  })
}

/** 句と文を、ほかの所で折れない塊にする(行より長い塊だけは中で折れる)。JpText と同じ。 */
const UNIT = { display: 'inline-block', maxWidth: '100%' } as const
/** 文と句に切る間、URL を 1 字の印に置き換える(URL の中の「?」「!」で切らないため)。私用領域の字で、本文には出ない。 */
const URL_MARK = '\uE000'
/** 句の中で折ってよい位置の印(ゼロ幅スペース U+200B)。前文の 1 句が 1 行に入らないときに、助詞を行頭に出さない位置を md に書く。画面には出さない。 */
const BREAK = '\u200B'

/**
 * 前文を、和文の折り方の決まり(所有者 2026-11-04:文ごとに行を始め、文の中は「、」「。」の後だけで折る。入る限り 1 行に詰める)
 * で描き、URL はリンクにする。折り方は JpText(jpLines)と同じ。前文の句は 402px の 1 行に入る長さに書いてある。
 */
export function PhrasedLinkify({ text }: { text: string }) {
  const parts = splitLinks(text)
  const urls = parts.flatMap((part) => part.kind === 'url' ? [part.value] : [])
  const masked = parts.map((part) => part.kind === 'url' ? URL_MARK : part.value).join('')
  let next = 0
  // 句(「、」「。」まで)は今までどおり 1 つの塊。句が 1 行に入らない時だけ、印(BREAK)の位置で句の中を折る。
  // 印で切った塊の末尾の空白は塊の外に出す(塊の中の行末の空白は描かれず、隣の塊と字が詰まるため)。
  const sentences = jpLines(masked).map((phrases) => phrases.map((phrase) => {
    const units = phrase.split(BREAK)
    return units.map((unit, u) => {
      const gap = u < units.length - 1 && unit.endsWith(' ')
      return { gap, pieces: (gap ? unit.slice(0, -1) : unit).split(URL_MARK).map((piece, i) => ({ url: i > 0 ? urls[next++] : undefined, piece })) }
    })
  }))
  const piecesOf = (pieces: { url: string | undefined; piece: string }[]) => pieces.map(({ url, piece }, i) => {
    const close = url === undefined ? '' : closeOf(piece)
    const open = pieces[i + 1] ? openOf(piece) : ''
    return <span key={i}>{url !== undefined && <LinkText url={url} open={openOf(pieces[i - 1]?.piece)} close={close} />}<JaChunks text={piece.slice(close.length, piece.length - open.length)} /></span>
  })
  return sentences.map((phrases, s) => (
    <span key={s} style={UNIT}>
      {phrases.map((units, p) => (
        <span key={p} style={UNIT}>
          {units.length === 1
            ? piecesOf(units[0]!.pieces)
            : units.map(({ gap, pieces }, u) => <Fragment key={u}><span style={UNIT}>{piecesOf(pieces)}</span>{gap && ' '}</Fragment>)}
        </span>
      ))}
    </span>
  ))
}

/** 表の升は、和文でも `lang="en"` を渡して語の間で折る(和文の塊に分けない)。 */
function Blocks({ blocks, lang }: { blocks: Block[]; lang: 'ja' | 'en' }) {
  return blocks.map((block, index) => {
    const seg = `b${index + 1}`
    if (block.kind === 'list') return <ul key={seg} data-legal-seg={seg}>{block.items.map((entry, n) => <li key={n} data-legal-leaf={`l${n + 1}`}><Linkify text={[entry.label, ...entry.sentences].filter(Boolean).join(' —— ')} lang={lang} /></li>)}</ul>
    if (block.kind === 'table') return <table key={seg} data-legal-seg={seg}><thead><tr>{block.header.map((cell, n) => <th key={n} data-legal-leaf={`r0c${n + 1}`}><Linkify text={cell} lang="en" /></th>)}</tr></thead><tbody>{block.rows.map((row, r) => <tr key={r}>{row.map((cell, c) => <td key={c} data-legal-leaf={`r${r + 1}c${c + 1}`}><Linkify text={cell} lang="en" /></td>)}</tr>)}</tbody></table>
    const Container = block.kind === 'note' ? 'blockquote' : 'div'
    return <Container key={seg} data-legal-seg={seg}>{block.sentences.map((sentence, n) => <p key={n} data-legal-leaf={`t${n + 1}`}><Linkify text={sentence} lang={lang} /></p>)}</Container>
  })
}

function ParagraphBody({ paragraph, lang }: { paragraph: Paragraph; lang: 'ja' | 'en' }) {
  return <>
    {paragraph.heading && <h3 data-legal-leaf="h">{paragraph.heading}</h3>}
    {paragraph.sentences.map((sentence, n) => <p key={n} data-legal-leaf={`t${n + 1}`}><Linkify text={sentence} lang={lang} /></p>)}
    {paragraph.items.length > 0 && <ol>{paragraph.items.map((item, n) => <li key={n} data-legal-seg={`i${n + 1}`} value={item.no}>{item.sentences.map((sentence, j) => <p key={j} data-legal-leaf={`t${j + 1}`}><Linkify text={sentence} lang={lang} /></p>)}<Blocks blocks={item.blocks} lang={lang} /></li>)}</ol>}
    <Blocks blocks={paragraph.blocks} lang={lang} />
  </>
}

export function LegalBody({ document, name, lang = 'ja', revised }: { document: LegalDocument; name: 'terms' | 'privacy'; lang?: 'ja' | 'en'; revised?: ReactNode }) {
  return <div className="public-legal-body" data-legal-body={name}>
    {revised}
    {/* 前文の折り方(PhrasedLinkify)は和文の決まり。英語は語の間で折れるので通さない。 */}
    {document.preamble.map((sentence, n) => <div key={n} data-legal-seg={`pre${n + 1}`}><p data-legal-leaf="t">{lang === 'en' ? <Linkify text={sentence} lang={lang} /> : <PhrasedLinkify text={sentence} />}</p></div>)}
    {document.articles.map((article) => <section key={article.no} data-legal-seg={`a${article.no}`}><h2 data-legal-leaf="h">{lang === 'en' ? <>Article {article.no} ({article.heading})</> : <>第 {article.no} 条({article.heading})</>}</h2><div className="bd">{article.paragraphs.map((paragraph, n) => paragraph.no
      ? (n > 0 && article.paragraphs[n - 1]?.no ? null : <ol key={n}>{article.paragraphs.slice(n).filter((entry, j, all) => entry.no && all.slice(0, j).every((prior) => prior.no)).map((entry, offset) => <li key={offset} data-legal-seg={`p${n + offset + 1}`} value={entry.no}><ParagraphBody paragraph={entry} lang={lang} /></li>)}</ol>)
      : <div key={n} data-legal-seg={`p${n + 1}`}><ParagraphBody paragraph={paragraph} lang={lang} /></div>)}</div></section>)}
  </div>
}
