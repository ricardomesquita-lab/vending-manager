"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

type CatalogueEntry = { id: string; name: string; category?: string; row: ReactNode };
type Panel = "create" | "search" | "list";
const actions: { panel: Panel; label: string }[] = [
  { panel: "create", label: "Novo Produto" },
  { panel: "search", label: "Pesquisa" },
  { panel: "list", label: "Lista Completa" },
];

function normalizeSearch(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-PT").trim();
}

export function ProductCatalogueSearch({
  entries,
  createContent,
  removedContent,
  catalogueError,
}: {
  entries: CatalogueEntry[];
  createContent: ReactNode;
  removedContent: ReactNode;
  catalogueError: boolean;
}) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const [createVisited, setCreateVisited] = useState(false);
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (panel === "search") inputRef.current?.focus();
  }, [panel]);

  const tokens = normalizeSearch(query).split(/\s+/).filter(Boolean);
  const results = tokens.length ? entries.filter(({ name, category }) => {
    const searchable = normalizeSearch([name, category].filter(Boolean).join(" "));
    return tokens.every((token) => searchable.includes(token));
  }) : [];

  const error = <p role="alert" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">Não foi possível carregar os produtos.</p>;

  return <>
    <div role="group" aria-label="Ações de produtos" className="flex flex-wrap gap-2">
      {actions.filter(({ panel }) => panel !== "create" || createContent != null).map(({ panel: target, label }) => (
        <button key={target} type="button" aria-controls={`products-${target}`} aria-expanded={panel === target}
          onClick={() => {
            if (target === "create") setCreateVisited(true);
            setPanel(panel === target ? null : target);
          }}
          className={`min-h-11 rounded-xl border px-3 py-2.5 text-sm font-semibold sm:px-5 ${panel === target
            ? "border-emerald-300 bg-emerald-100 text-emerald-950"
            : target === "create" ? "border-[var(--brand)] bg-[var(--brand)] text-white"
              : "border-[var(--line)] bg-white text-[var(--brand)] hover:bg-emerald-50"}`}>
          {label}
        </button>
      ))}
    </div>

    {createContent != null && <section id="products-create" aria-label="Criar produto" hidden={panel !== "create"} className="mt-4">
      {createVisited && createContent}
    </section>}

    <section id="products-search" aria-label="Pesquisa de produtos" hidden={panel !== "search"} className="mt-4">
      {panel === "search" && (catalogueError ? error : <>
        <label className="mb-3 block max-w-lg text-sm font-medium">
          Pesquisar produtos
          <input ref={inputRef} type="search" placeholder="Nome ou categoria" value={query} onChange={(event) => setQuery(event.target.value)}
            className="mt-1 block w-full rounded-xl border border-[var(--line)] bg-white px-3 py-2.5 text-base font-normal" />
        </label>
        {tokens.length > 0 && <CatalogueResults entries={results} emptyMessage="Não foram encontrados produtos." />}
      </>)}
    </section>

    <section id="products-list" aria-label="Lista completa de produtos" hidden={panel !== "list"} className="mt-4">
      {panel === "list" && <>
        {catalogueError ? error : <CatalogueResults entries={entries} emptyMessage="Ainda não há produtos." />}
        {removedContent}
      </>}
    </section>
  </>;
}

function CatalogueResults({ entries, emptyMessage }: { entries: CatalogueEntry[]; emptyMessage: string }) {
  return <>
    <p role="status" className="mb-3 text-sm text-[var(--muted)]">
      {entries.length === 0 ? emptyMessage : `${entries.length} ${entries.length === 1 ? "produto" : "produtos"}`}
    </p>
    {entries.length > 0 && <div className="overflow-x-auto rounded-2xl border border-[var(--line)] bg-white">
      <table className="w-full min-w-[780px] text-left text-sm">
        <thead className="border-b border-[var(--line)] bg-slate-50 text-xs uppercase text-slate-500">
          <tr>
            <th scope="col" className="w-56 px-4 py-3">Produto</th>
            <th scope="col" className="px-4 py-3">Categoria</th>
            <th scope="col" className="px-4 py-3">Custo s/ IVA</th>
            <th scope="col" className="px-4 py-3">Preço c/ IVA</th>
            <th scope="col" className="px-4 py-3">IVA</th>
            <th scope="col" className="px-4 py-3">Estado</th>
          </tr>
        </thead>
        <tbody>{entries.map(({ row }) => row)}</tbody>
      </table>
    </div>}
  </>;
}
