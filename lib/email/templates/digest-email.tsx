import {
  Body,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Link,
  Preview,
  Section,
  Text,
} from "@react-email/components";
import type { DigestArticle, OrganizedDigest } from "@/lib/digest/types";
import { WEEK_MS } from "@/lib/digest/weekly";
import { briefText } from "@/lib/email/brief";
import { emailFont, emailTheme } from "@/lib/email/theme";

export type LinkFn = (article: DigestArticle) => string;
const defaultLink: LinkFn = (a) => a.url ?? "";

const formatDate = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  month: "long",
  day: "numeric",
});

interface DigestEmailProps {
  digest: OrganizedDigest;
  buildLink?: LinkFn;
}

export function DigestEmail({ digest, buildLink = defaultLink }: DigestEmailProps) {
  const start = formatDate.format(digest.date.getTime() - WEEK_MS);
  const end = formatDate.format(digest.date);
  const heading = `${start}至${end} · ${digest.articleIds.length} 篇订阅重点`;

  return (
    <Html lang="zh-CN">
      <Head />
      <Preview>{`Feedwise 每周精选 · ${heading}`}</Preview>
      <Body style={styles.body}>
        <Container style={styles.container}>
          <Section style={styles.header}>
            <Heading as="h1" style={styles.h1}>
              Feedwise 每周精选
            </Heading>
            <Text style={styles.headerMeta}>{heading}</Text>
          </Section>

          <Section style={styles.body2}>
            {digest.groups.map(({ label, articles }) => (
              <Section key={label}>
                <Heading as="h2" style={styles.h2}>
                  {label} <span style={styles.h2Count}>（{articles.length}）</span>
                </Heading>
                {articles.map((article) => (
                  <ArticleItem key={article.id} article={article} link={buildLink} />
                ))}
              </Section>
            ))}
          </Section>

          <Hr style={styles.hr} />
          <Section style={styles.footer}>
            <Text style={styles.footerText}>
              可在 Feedwise 的邮件摘要设置中调整订阅范围或关闭周报。
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

function ArticleItem({ article, link }: { article: DigestArticle; link: LinkFn }) {
  const brief = briefText(article.aiSummary) || briefText(article.summary);
  const title = briefText(article.title, 90) || brief || "无标题";
  const date = article.publishedAt ? formatDate.format(article.publishedAt) : "";
  return (
    <Section style={styles.item}>
      <Link href={link(article)} style={styles.itemTitle}>
        {title}
      </Link>
      <Text style={styles.itemMeta}>{[article.feedTitle, date].filter(Boolean).join(" · ")}</Text>
      {brief && brief !== title && <Text style={styles.itemBrief}>{brief}</Text>}
    </Section>
  );
}

const styles = {
  body: {
    margin: 0,
    padding: 0,
    backgroundColor: emailTheme.pageBackground,
    fontFamily: emailFont.family,
    color: emailTheme.foreground,
  } as React.CSSProperties,
  container: {
    width: "100%",
    maxWidth: 640,
    margin: "0 auto",
    backgroundColor: emailTheme.background,
    borderRadius: 8,
    overflow: "hidden",
    padding: 0,
  } as React.CSSProperties,
  header: {
    padding: "18px 28px",
    borderBottom: `1px solid ${emailTheme.border}`,
  } as React.CSSProperties,
  h1: {
    margin: 0,
    fontSize: 18,
    fontWeight: 600,
    color: emailTheme.foreground,
  } as React.CSSProperties,
  headerMeta: {
    margin: "4px 0 0 0",
    color: emailTheme.mutedForeground,
    fontSize: 12,
  } as React.CSSProperties,
  body2: {
    padding: "24px 28px",
  } as React.CSSProperties,
  h2: {
    margin: "0 0 12px 0",
    fontSize: 15,
    fontWeight: 600,
    color: emailTheme.foreground,
    borderBottom: `1px solid ${emailTheme.border}`,
    paddingBottom: 6,
  } as React.CSSProperties,
  h2Count: {
    color: emailTheme.mutedForeground,
    fontSize: 12,
    fontWeight: 400,
  } as React.CSSProperties,
  item: {
    marginBottom: 14,
    paddingBottom: 12,
    borderBottom: `1px solid ${emailTheme.border}`,
  } as React.CSSProperties,
  itemTitle: {
    color: emailTheme.foreground,
    textDecoration: "none",
    fontWeight: 500,
    fontSize: 15,
    display: "block",
    marginBottom: 2,
  } as React.CSSProperties,
  itemMeta: {
    margin: "2px 0 0 0",
    color: emailTheme.mutedForeground,
    fontSize: 12,
  } as React.CSSProperties,
  itemBrief: {
    margin: "6px 0 0 0",
    color: emailTheme.foreground,
    fontSize: 13,
    lineHeight: 1.55,
  } as React.CSSProperties,
  hr: {
    border: "none",
    borderTop: `1px solid ${emailTheme.border}`,
    margin: 0,
  } as React.CSSProperties,
  footer: {
    padding: "14px 28px",
    backgroundColor: emailTheme.muted,
  } as React.CSSProperties,
  footerText: {
    margin: 0,
    color: emailTheme.mutedForeground,
    fontSize: 12,
    textAlign: "center",
  } as React.CSSProperties,
};
