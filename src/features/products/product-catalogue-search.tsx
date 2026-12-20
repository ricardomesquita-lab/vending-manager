"use client";

import { useState, type ReactNode } from "react";

type CatalogueEntry = { id: string; name: string; category?: string; row: ReactNode };

function normalizeSearch(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-PT").trim();
}

export function ProductCatalogueSearch({
  entries,
}: {
  entries: CatalogueEntry[];
}) {
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const search = normalizeSearch(query);
  const tokens = search.split(/\s+/).filter(Boolean);
  const visible = search
    ? entries.filter(({ name, category }) => {
        const searchable = normalizeSearch([name, category].filter(Boolean).join(" "));
        return tokens.every((token) => searchable.includes(token));
      })
    : showAll ? entries : [];

  return <>
    <div className="mb-3 flex flex-wrap items-end gap-3">
      <label className="min-w-0 flex-1 text-sm font-medium">
        Pesquisar produtos
        <input
          type="search"
          placeholder="Nome ou categoria"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setShowAll(false);
          }}
          className="mt-1 block w-full rounded-xl border border-[var(--line)] bg-white px-3 py-2.5 text-base font-normal"
        />
      </label>
      <button
        type="button"
        aria-controls="product-catalogue-results"
        aria-expanded={showAll || Boolean(search)}
        onClick={() => {
          setQuery("");
          setShowAll(!showAll);
        }}
        className="rounded-xl border border-[var(--line)] bg-white px-4 py-2.5 text-sm font-semibold text-[var(--brand)]"
      >
        {showAll ? "Ocultar lista" : "Ver lista completa"}
      </button>
    </div>
    <div id="product-catalogue-results">
      <p role="status" className="mb-3 text-sm text-[var(--muted)]">
        {search || showAll
          ? visible.length === 0 ? "Não foram encontrados produtos." : `${visible.length} ${visible.length === 1 ? "produto" : "produtos"}`
          : "Escreve para encontrar um produto ou abre a lista completa."}
      </p>
      {visible.length > 0 && <div className="overflow-x-auto rounded-2xl border border-[var(--line)] bg-white">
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
          <tbody>{visible.map(({ row }) => row)}</tbody>
        </table>
      </div>}
    </div>
  </>;
}
