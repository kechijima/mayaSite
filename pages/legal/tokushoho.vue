<script setup lang="ts">
// 特定商取引法に基づく表記。項目は mayadan.jp/law(販売業者・販売責任者・所在地・連絡先・
// 販売価格・必要料金・引渡し時期・支払方法・キャンセル)を土台に、このサイトはデジタル
// コンテンツの継続課金なので「お支払い時期」「解約」「動作環境」を足している。
// 2026-12-29: 修正依頼を受けて「返品・交換・キャンセル」「不具合がある場合」「月額サービスの解約」を
// 指定の文面に差し替え、販売価格・お支払い時期の「記事の単体購入」を鑑定結果の閲覧と分かる表記にした。
// 運営者名・連絡先は utils/legalInfo.ts、価格は utils/checkout.ts の PLANS から取る。
import { OPERATOR } from '~/utils/legalInfo'
import { PLANS, formatYen } from '~/utils/checkout'

const ITEMS: { label: string; value: string }[] = [
  { label: '販売業者', value: OPERATOR.name },
  { label: '運営統括責任者', value: OPERATOR.representative },
  { label: '所在地', value: OPERATOR.address },
  { label: '電話番号', value: OPERATOR.phone },
  { label: 'メールアドレス', value: OPERATOR.email },
  {
    label: '販売価格',
    value: `有料会員（すべての鑑定結果を閲覧できる月額サービス）：月額 ${formatYen(PLANS.subscription.price)}（税込）\n鑑定結果の閲覧（KINごとの個別購入）：1件 ${formatYen(PLANS.single.price)}（税込）`
  },
  { label: '商品代金以外の必要料金', value: 'インターネット接続料金・通信料金はお客様のご負担となります。' },
  { label: 'お支払い方法', value: 'クレジットカード' },
  {
    label: 'お支払い時期',
    value: '有料会員（月額サービス）：お申し込み時に初月分をお支払いいただき、以降は毎月の更新日に自動で決済されます。\n鑑定結果の閲覧（KINごとの個別購入）：ご購入時にお支払いいただきます。'
  },
  { label: 'サービスの提供時期', value: 'お支払い手続きの完了後、ただちにご覧いただけます。' },
  {
    label: '返品・交換・キャンセル',
    value: 'デジタルコンテンツの性質上、決済完了後のお客様のご都合による返品・交換・キャンセル・返金はお受けしておりません。月額サービスについても、利用期間途中の解約による日割り返金は行っておりません。'
  },
  {
    label: '不具合がある場合',
    value: `決済後に購入した記事や契約対象のコンテンツが閲覧できないなどの不具合がある場合は、上記のメールアドレス（${OPERATOR.email}）へご連絡ください。購入・契約内容を確認のうえ、正常に閲覧できるよう対応いたします。当社の責任による不具合でサービスを提供できない場合は、未提供分に相当する代金を返金いたします。\n\n返金は、原則として購入時に利用された決済方法を通じて行います。返金の反映時期は、カード会社等により異なります。`
  },
  {
    label: '月額サービスの解約',
    value: '月額サービスは、解約手続きが完了するまで毎月自動更新されます。\n\n解約をご希望の場合は、次回決済日の5日前までにマイページでの解約操作により手続きを行ってください。期限までに解約手続きが完了した場合、次回以降の請求は発生しません。\n\n解約後のコンテンツ閲覧は、解約手続き完了時に終了となります。\n\n記事ごとの個別購入には、自動更新や継続課金はありません。'
  },
  { label: '動作環境', value: '最新のブラウザ（Safari / Chrome / Edge / Firefox）を推奨します。' }
]
</script>

<template>
  <div class="paper-page">
    <div class="sheet">
      <div class="masthead masthead--plain">
        <span class="masthead__eyebrow">LEGAL</span>
        <h1 class="font-display masthead__title">特定商取引法に基づく表記</h1>
      </div>

      <div class="mx-auto mt-8 max-w-[720px]">
        <section class="panel">
          <dl class="legallist">
            <div v-for="item in ITEMS" :key="item.label">
              <dt>{{ item.label }}</dt>
              <dd class="whitespace-pre-line">{{ item.value }}</dd>
            </div>
          </dl>
        </section>
        <LegalLinks />
      </div>
    </div>
  </div>
</template>
