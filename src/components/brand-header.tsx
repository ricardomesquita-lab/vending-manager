import Image from "next/image";
import Link from "next/link";

export function BrandHeader() {
  return (
    <header className="app-brand-header">
      <div className="app-brand-inner">
        <Link href="/dashboard" aria-label="Vending Manager · The X — voltar ao início" className="app-brand-link">
          <Image
            src="/brand/vending-manager-the-x.svg"
            alt="Vending Manager · The X"
            width={272}
            height={54}
            loading="eager"
            unoptimized
          />
        </Link>
      </div>
    </header>
  );
}
