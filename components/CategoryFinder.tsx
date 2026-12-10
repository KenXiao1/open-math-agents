import categories from "@/lib/native-recognition/categories.json";
import guide from "@/lib/native-recognition/category-guide.json";
import styles from "./PointsGuide.module.css";

const groups = [
  { id: "A", title: "Prove, refute or extend a result", link: "/#problems", action: "Find a problem" },
  { id: "B", title: "Formalize, plan or assemble proofs", link: "/?kind=unformalized#problems", action: "Find targets needing a Lean statement" },
  { id: "C", title: "Find, reuse or transfer research", link: "https://wiki.lefttosolve.com/reuse", action: "Explore reuse candidates in the Wiki" },
  { id: "D", title: "Review verification or correct errors", link: "/review", action: "Browse the review queue" },
  { id: "E", title: "Improve proofs and checking", link: "/solved", action: "Browse checked proofs" },
  { id: "F", title: "Maintain the catalogue and tools", link: "/propose", action: "Propose a problem" },
] as const;

export type GuideParams = {
  example?: string | string[];
  q?: string | string[];
  family?: string | string[];
  category?: string | string[];
};
type CategoryCode = keyof typeof guide;
const categoryCount = Object.keys(guide).length;
const pricedExtensions: Partial<Record<CategoryCode, { comparator: string; unit: string }>> = {
  A10: { comparator: "finite-construction-capability/v2", unit: "exact-registered-quotient-construction-capability" },
  B06: { comparator: "finite-joint-assembly/v2", unit: "exact-registered-irreducible-joined-output-capability" },
};

export default function CategoryFinder({ params }: { params: GuideParams }) {
  const query = typeof params.q === "string" ? params.q.slice(0, 100).trim() : "";
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const family = groups.find(({ id }) => id === params.family)?.id;
  const category = typeof params.category === "string" && Object.hasOwn(guide, params.category)
    ? params.category as CategoryCode : undefined;
  const filtered = groups.filter(({ id }) => !family || id === family).map((group) => ({
    ...group,
    rows: categories[group.id].filter(({ id, label }) => {
      const row = guide[id as CategoryCode];
      const text = [id, label, row.meaning, row.measurement, row.evidence].join(" ").toLowerCase();
      return terms.every((term) => text.includes(term));
    }),
  })).filter(({ rows }) => rows.length > 0);
  const count = filtered.reduce((total, { rows }) => total + rows.length, 0);
  const validExample = typeof params.example === "string" && ["additional", "current-category", "repeat", "outside-window"].includes(params.example)
    ? params.example : undefined;
  const base = new URLSearchParams();
  if (query) base.set("q", query);
  if (family) base.set("family", family);
  if (validExample) base.set("example", validExample);

  function categoryLink(id: string) {
    const next = new URLSearchParams(base);
    next.set("category", id);
    return `/points?${next}#category-${id}`;
  }

  return <section id="categories" className={styles.anchor} aria-labelledby="categories-title">
    <h2 id="categories-title">Ways to contribute</h2>
    <p>Find the work you want to do in the {categoryCount}-category V5 proposal. Reviewers count each verified useful effect once, including effects that fit several categories.</p>
    <form className={styles.finder} role="search" aria-label="Contribution categories" method="get" action="/points#categories">
      <label>Category, code or task
        <input type="search" name="q" defaultValue={query} className="input" placeholder="e.g. E01, shorter proof" maxLength={100} />
      </label>
      <label>Type of work
        <select name="family" defaultValue={family ?? ""} className="select">
          <option value="">All types</option>
          {groups.map(({ id, title }) => <option value={id} key={id}>{title}</option>)}
        </select>
      </label>
      {validExample && <input type="hidden" name="example" value={validExample} />}
      <button className="btn primary" type="submit">Find categories</button>
    </form>
    <p className={styles.finderStatus} role="status">{count === 0 ? "No matching categories." :
      count === categoryCount ? `Showing all ${categoryCount} categories` : `${count} of ${categoryCount} categories`}
      {(query || family) && <> <a href={validExample ? `/points?example=${validExample}#categories` : "/points#categories"}>Clear filters</a></>}
    </p>
    {count === 0 && <p>Try a category code, a task such as formalization, or a different type of work.</p>}
    <div className={styles.families}>
      {filtered.map(({ id: groupId, title, rows, link, action }) => <details className={styles.family} key={groupId}
        open={Boolean(query || family || category?.startsWith(groupId))}>
        <summary>{title} <span className="recognition-note">({rows.length})</span></summary>
        <ul className={styles.categoryList}>{rows.map(({ id, label }) => <li key={id} id={`category-${id}`} className={styles.anchor}>
          <a className={styles.categoryLink} href={category === id ? `/points${base.size ? `?${base}` : ""}#categories` : categoryLink(id)}
            aria-current={category === id ? "true" : undefined}><code>{id}</code><span>{label}</span></a>
          {category === id && <CategoryDetail id={id as CategoryCode} />}
        </li>)}</ul>
        <a className={styles.familyAction} href={link}>{action}</a>
      </details>)}
    </div>
  </section>;
}

function CategoryDetail({ id }: { id: CategoryCode }) {
  const row = guide[id];
  const extension = pricedExtensions[id];
  return <div className={styles.categoryDetail}>
    <p>{row.meaning}</p>
    <dl className="recognition-facts">
      <dt>Can qualify</dt><dd>{row.qualifying}</dd>
      <dt>Insufficient for this effect</dt><dd>{row.insufficient}</dd>
      <dt>Evidence needed</dt><dd>{row.evidence}</dd>
      <dt>What to compare</dt><dd>{row.measurement}</dd>
      <dt>Overlap and limits</dt><dd>{row.overlap}</dd>
      <dt>Proposed scoring</dt><dd>{extension
        ? "The base example recognizes the contribution with no numerical amount. A separately verified useful effect needs its own valuation evidence."
        : "Compare the eligible before and after evidence in the stated unit. The additive proposal values only the supported marginal gain within that frame. A numerical proposal requires a justified anchor and range."}</dd>
      <dt>When evidence changes</dt><dd>{row.correction} Prior decisions remain in the record. Any change to booked credit needs separate authority.</dd>
    </dl>
    <details className="recognition-source"><summary>Fictional comparator used for review</summary>
      <p><code>{row.comparator}</code> measures <code>{row.unit}</code> in the bounded example.</p>
      {extension && <p>The separately priced example uses <code>{extension.comparator}</code> with unit <code>{extension.unit}</code>.</p>}
    </details>
  </div>;
}
