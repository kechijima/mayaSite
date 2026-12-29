// 利用規約・プライバシーポリシー・特定商取引法に基づく表記で共通に使う運営者情報と日付。
// 3ページで食い違わないよう、運営者名・連絡先・制定日はここだけで管理する。
// 変えるときはここだけ書き換える(各ページ側は触らなくてよい)。
// 価格は utils/checkout.ts の PLANS を各ページが直接参照する(二重管理しない)。
// 2026-11-25: 運営統括責任者・所在地・電話番号・メールアドレスを、確認表(JMBマヤ暦 規約・表記の確認表)の回答で埋めた。
// 2026-12-29: 運営者名を「マヤ暦実行委員会」から「日本人材育成教育協会株式会社」に変更(本人依頼)。フッターの著作権表示も同じ名義。
// 所在地と電話番号は公開せず「請求があれば遅滞なく開示します」とする(回答どおり)。

const DISCLOSED_ON_REQUEST = '請求があれば遅滞なく開示します'

export const OPERATOR = {
  /** サイト名(規約上の「本サービス」の呼び名) */
  serviceName: 'JMBマヤ暦 無料診断',
  /** 運営者名。フッターの著作権表示と同じ名義 */
  name: '日本人材育成教育協会株式会社',
  representative: '吉田　抽香里',
  address: DISCLOSED_ON_REQUEST,
  phone: DISCLOSED_ON_REQUEST,
  /** お問い合わせ窓口を兼ねる(特定商取引法に基づく表記・プライバシーポリシー) */
  email: 'jmbmayacalendar@gmail.com'
} as const

export interface LegalDates {
  enacted: string
  revised?: string
}

// 制定日は公開(本番デプロイ)した日に合わせる。改定したら revised を足す。
// 2026-12-16 に利用規約・プライバシーポリシーを改定(運営者名の変更)。2026-12-29 に利用規約を改定(料金・解約・返金の表記)。
export const TERMS_DATES: LegalDates = { enacted: '2026年11月11日', revised: '2026年12月29日' }
export const PRIVACY_DATES: LegalDates = { enacted: '2026年11月11日', revised: '2026年12月16日' }

/** 規約類の相互リンク(各ページ末尾・フッター) */
export const LEGAL_LINKS = [
  { to: '/legal/terms', label: '利用規約' },
  { to: '/legal/privacy', label: 'プライバシーポリシー' },
  { to: '/legal/tokushoho', label: '特定商取引法に基づく表記' }
] as const

/** 規約の1条。body の文字列は段落、配列は番号付きの項(1. 2. …)、{ bullets } は箇条書き */
export type LegalBlock = string | string[] | { bullets: string[] }
export interface LegalSection {
  heading: string
  body: LegalBlock[]
}
