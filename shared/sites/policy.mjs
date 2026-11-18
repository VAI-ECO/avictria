/** Site-owned policies. Neither the neutral identity kit nor VAIRIFY owns Chat. */
export function contactFlags(value = "") {
  const text = String(value)
    .normalize("NFKC")
    .replace(/[\p{Cf}\u200B-\u200D\uFEFF]/gu, "");
  const flags = [];
  if (
    /[\w.+-]+\s*(?:@|\[at\]|\(at\))\s*[\w-]+\s*(?:\.|\[dot\]|\(dot\))\s*[a-z]{2,}/i.test(
      text,
    )
  )
    flags.push("email");
  if (/(?:\+?\d[\s().-]*){7,}/.test(text)) flags.push("phone");
  if (
    /(?:^|\s)@[a-z\d_][a-z\d_.-]{2,}|(?:whats\s*app|telegram|snap\s*chat|instagram|insta|signal|kik|wechat|t\.me|wa\.me)\s*[:/@.\s-]*[a-z\d_+]/i.test(
      text,
    )
  )
    flags.push("messaging handle");
  if (/https?:\/\/|www\./i.test(text)) flags.push("off-site link");
  return [...new Set(flags)];
}

export function moderationFlags(
  {
    name = "",
    title = "",
    bio = "",
    attributes = {},
    gallery = [],
    externalReviews = [],
  },
  words = [],
) {
  const text = [
    name,
    title,
    bio,
    attributes.height,
    ...(attributes.languages || []),
    ...gallery.map((g) => g.caption),
    ...externalReviews.map((r) => r.caption),
  ]
    .join(" ")
    .toLocaleLowerCase()
    .normalize("NFKC")
    .replace(/[\p{Cf}\u200B-\u200D\uFEFF]/gu, "");
  return [
    ...contactFlags(text),
    ...words
      .filter((word) => word && text.includes(String(word).toLocaleLowerCase()))
      .map(() => "moderation word"),
  ];
}

export function activeMembership(user, now = Date.now(), level = "PRO") {
  const levels = { GO: 1, ACCESS: 2, PRO: 3 };
  return (
    !!user?.platform_vai &&
    /^[A-Z]{3}[0-9]{5}$/.test(user.platform_vai) &&
    (levels[user.level] || 0) >= (levels[level] || 3) &&
    Date.parse(user.active_until) > now
  );
}

export function publicUser(row, now = Date.now()) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    platformVai: formatVai(row.platform_vai),
    level: row.level,
    activeVai: activeMembership(row, now),
    activeUntil: row.active_until,
    originating: !!row.originating,
    maskedPrior: JSON.parse(row.masked_prior || "[]"),
    mode: "DEMO",
  };
}

export const formatVai = (value) =>
  value ? `${value.slice(0, 3)}-${value.slice(3)}` : null;
