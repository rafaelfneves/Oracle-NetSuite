import { useState } from "react";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ClipboardList,
  Download,
  FileSpreadsheet,
  FileText,
  GitBranch,
  PackageCheck,
  ReceiptText,
  ScanBarcode,
  Search,
  ShieldCheck,
  ShoppingCart,
} from "lucide-react";

/* ------------------------------------------------------------------ data */

type CsvFile = {
  id: string;
  filename: string;
  label: string;
  recordType: string;
  note: string;
  headers: string[];
  rows: string[][];
};

const CSV_FILES: CsvFile[] = [
  {
    id: "customers",
    filename: "customers.csv",
    label: "Customers",
    recordType: "Setup > Import/Export > Import CSV Records → Customer",
    note: "Hospitais e clínicas que compram os equipamentos.",
    headers: ["External ID", "Company Name", "Email", "Phone", "Subsidiary"],
    rows: [
      ["CUST001", "Hospital Santa Clara", "compras@santaclara.com.br", "21 3333-1001", "Physiometrix BR"],
      ["CUST002", "Clinica Vida Plena", "contato@vidaplena.com.br", "21 3333-1002", "Physiometrix BR"],
      ["CUST003", "Hospital Sao Lucas", "suprimentos@saolucas.com.br", "21 3333-1003", "Physiometrix BR"],
    ],
  },
  {
    id: "items",
    filename: "items.csv",
    label: "Items",
    recordType: "Setup > Import/Export > Import CSV Records → Inventory Item",
    note: "Equipamentos com Use Serial Numbers = Yes; acessório sem série.",
    headers: ["External ID", "Item Name", "Display Name", "Type", "Use Serial Numbers", "Sales Price", "Location"],
    rows: [
      ["ITEM001", "EQ-MON-001", "Monitor Multiparametrico", "Inventory Item", "Yes", "18500", "Matriz RJ"],
      ["ITEM002", "EQ-VENT-001", "Ventilador Pulmonar", "Inventory Item", "Yes", "42000", "Matriz RJ"],
      ["ITEM003", "EQ-ECG-001", "Eletrocardiografo 12 Canais", "Inventory Item", "Yes", "9800", "Matriz RJ"],
      ["ITEM004", "ACC-CABO-001", "Cabo de ECG", "Inventory Item", "No", "450", "Matriz RJ"],
    ],
  },
  {
    id: "vendors",
    filename: "vendors.csv",
    label: "Vendors",
    recordType: "Setup > Import/Export > Import CSV Records → Vendor",
    note: "Fornecedores dos equipamentos, para o fluxo de compras.",
    headers: ["External ID", "Company Name", "Email", "Subsidiary"],
    rows: [
      ["VEND001", "MedSupply Brasil", "vendas@medsupply.com.br", "Physiometrix BR"],
      ["VEND002", "TechMed Import", "contato@techmed.com.br", "Physiometrix BR"],
    ],
  },
  {
    id: "inventory",
    filename: "inventory_serial.csv",
    label: "Inventory / Serial",
    recordType: "Transactions > Inventory > Adjust Inventory (com série)",
    note: "Saldo inicial: cada equipamento entra com seu número de série.",
    headers: ["Item", "Serial Number", "Location", "Quantity Available", "Status"],
    rows: [
      ["EQ-MON-001", "MON2026001", "Matriz RJ", "1", "Available"],
      ["EQ-MON-001", "MON2026002", "Matriz RJ", "1", "Available"],
      ["EQ-VENT-001", "VENT2026001", "Matriz RJ", "1", "Available"],
      ["EQ-ECG-001", "ECG2026001", "Matriz RJ", "1", "Available"],
    ],
  },
];

const FLOW = [
  {
    id: "so",
    icon: ShoppingCart,
    step: "01",
    title: "Sales Order",
    status: "Pending Fulfillment",
    detail:
      "Pedido do Hospital Santa Clara: 1× EQ-MON-001 (R$ 18.500). Como passa de R$ 10.000, o SuiteFlow manda para aprovação do gerente antes de liberar a expedição.",
    fields: ["Customer: Hospital Santa Clara", "Item: EQ-MON-001", "Amount: R$ 18.500", "Status: Pending Approval → Pending Fulfillment"],
  },
  {
    id: "if",
    icon: PackageCheck,
    step: "02",
    title: "Item Fulfillment",
    status: "Shipped",
    detail:
      "Na expedição, informo o número de série MON2026001. É aqui que nasce a rastreabilidade: esse serial sai do estoque Matriz RJ vinculado a esse pedido e a esse cliente.",
    fields: ["Location: Matriz RJ", "Serial Number: MON2026001", "Quantity: 1", "Status: Shipped"],
  },
  {
    id: "inv",
    icon: ReceiptText,
    step: "03",
    title: "Invoice",
    status: "Pending Billing → Billed",
    detail:
      "Com o fulfillment feito, gero a Invoice a partir do Sales Order. O financeiro enxerga o faturamento e o histórico do equipamento continua rastreável pelo serial.",
    fields: ["Created From: Sales Order", "Amount: R$ 18.500", "Terms: Net 30", "Status: Open"],
  },
];

const SEARCHES = [
  {
    title: "Estoque baixo",
    type: "Item",
    criteria: "Type = Inventory Item · Quantity Available < 5",
    columns: "Item Name · Display Name · Quantity Available · Location",
    use: "Antecipar compra antes de faltar equipamento para vender.",
  },
  {
    title: "Pedidos pendentes",
    type: "Transaction",
    criteria: "Type = Sales Order · Status = Pending Fulfillment",
    columns: "Document Number · Customer · Amount · Date",
    use: "Fila diária da expedição: o que falta separar e enviar.",
  },
  {
    title: "Equipamentos por cliente",
    type: "Transaction / Serial",
    criteria: "Type = Item Fulfillment · Serial Number is not empty",
    columns: "Serial Number · Item · Customer · Ship Date",
    use: "Rastreabilidade: qual serial está em qual hospital, para suporte e garantia.",
  },
];

const SUITESCRIPT = `/**
 * @NApiVersion 2.1
 * @NScriptType UserEventScript
 */
define(['N/error'], (error) => {
  const beforeSubmit = (context) => {
    const rec = context.newRecord;
    const lines = rec.getLineCount({ sublistId: 'item' });

    for (let i = 0; i < lines; i++) {
      const serial = rec.getSublistValue({
        sublistId: 'item',
        fieldId: 'custcol_serial_number',
        line: i,
      });

      if (!serial) {
        throw error.create({
          name: 'MISSING_SERIAL',
          message: 'Informe o numero de serie do equipamento antes de salvar.',
        });
      }
    }
  };

  return { beforeSubmit };
});`;

/* ------------------------------------------------------------- downloads */

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function csvText(file: CsvFile): string {
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return [file.headers, ...file.rows].map((r) => r.map(esc).join(",")).join("\r\n") + "\r\n";
}

/** Minimal one-page PDF, built by hand so no external library is needed. */
function buildPdf(): Blob {
  type Line = { text: string; size: number; bold?: boolean; gap?: number; color?: string };
  const lines: Line[] = [
    { text: "Oracle NetSuite - Projeto de Estudo", size: 19, bold: true, color: "0.07 0.24 0.35" },
    { text: "Rafael Neves | Equipamentos Medicos com Numero de Serie", size: 11, gap: 16, color: "0.35 0.43 0.48" },
    { text: "Objetivo", size: 13, bold: true, gap: 6, color: "0.05 0.49 0.48" },
    { text: "Simular, em sandbox, o ciclo de uma empresa que vende equipamentos medicos", size: 10.5 },
    { text: "rastreados por numero de serie: cadastro, estoque, venda, expedicao e faturamento.", size: 10.5, gap: 14 },
    { text: "CSV Import (dados mestres)", size: 13, bold: true, gap: 6, color: "0.05 0.49 0.48" },
    { text: "- customers.csv: 3 hospitais/clinicas (External ID CUST001-CUST003)", size: 10.5 },
    { text: "- items.csv: 3 equipamentos com Use Serial Numbers = Yes + 1 acessorio sem serie", size: 10.5 },
    { text: "- vendors.csv: 2 fornecedores (MedSupply Brasil, TechMed Import)", size: 10.5 },
    { text: "- inventory_serial.csv: saldo inicial com os seriais MON2026001, MON2026002,", size: 10.5 },
    { text: "  VENT2026001 e ECG2026001 na Matriz RJ", size: 10.5, gap: 14 },
    { text: "Fluxo principal", size: 13, bold: true, gap: 6, color: "0.05 0.49 0.48" },
    { text: "Sales Order -> Item Fulfillment (informa a serie) -> Invoice", size: 11, bold: true },
    { text: "Exemplo: Hospital Santa Clara compra 1 monitor EQ-MON-001 (R$ 18.500); na", size: 10.5 },
    { text: "expedicao o serial MON2026001 e vinculado ao pedido e ao cliente.", size: 10.5, gap: 14 },
    { text: "Saved Searches", size: 13, bold: true, gap: 6, color: "0.05 0.49 0.48" },
    { text: "- Estoque baixo: Item + Quantity Available < 5", size: 10.5 },
    { text: "- Pedidos pendentes: Sales Order + Status = Pending Fulfillment", size: 10.5 },
    { text: "- Equipamentos por cliente: Serial Number + Customer", size: 10.5, gap: 14 },
    { text: "SuiteFlow", size: 13, bold: true, gap: 6, color: "0.05 0.49 0.48" },
    { text: "Sales Order acima de R$ 10.000 vai para aprovacao do gerente antes do fulfillment.", size: 10.5, gap: 14 },
    { text: "SuiteScript 2.1 - User Event (beforeSubmit)", size: 13, bold: true, gap: 6, color: "0.05 0.49 0.48" },
    { text: "Valida se o numero de serie foi preenchido em cada linha do item; se faltar,", size: 10.5 },
    { text: "lanca N/error e impede salvar o registro.", size: 10.5, gap: 14 },
    { text: "O que aprendi", size: 13, bold: true, gap: 6, color: "0.05 0.49 0.48" },
    { text: "Saved Search monto igual SQL: criterio, filtro e coluna de resultado. O serial", size: 10.5 },
    { text: "conecta estoque, venda e cliente - e a base da rastreabilidade pos-venda.", size: 10.5 },
  ];

  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  let y = 792;
  const ops: string[] = [];
  for (const line of lines) {
    y -= line.size + (line.gap ?? 3);
    ops.push(
      `BT /${line.bold ? "F2" : "F1"} ${line.size} Tf ${line.color ?? "0.06 0.15 0.21"} rg 48 ${y.toFixed(1)} Td (${esc(line.text)}) Tj ET`,
    );
  }
  // Header rule
  ops.unshift("0.05 0.49 0.48 rg 0 812 612 6 re f");

  const stream = ops.join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;

  return new Blob([pdf], { type: "application/pdf" });
}

/* ------------------------------------------------------------------- app */

export default function App() {
  const [activeCsv, setActiveCsv] = useState<CsvFile>(CSV_FILES[1]);
  const [activeStep, setActiveStep] = useState(FLOW[0]);
  const [lastDownload, setLastDownload] = useState<string | null>(null);

  const saveCsv = (file: CsvFile) => {
    downloadBlob(new Blob(["\ufeff" + csvText(file)], { type: "text/csv;charset=utf-8" }), file.filename);
    setLastDownload(file.filename);
  };

  const savePdf = () => {
    downloadBlob(buildPdf(), "Projeto_NetSuite_Rafael_Neves.pdf");
    setLastDownload("Projeto_NetSuite_Rafael_Neves.pdf");
  };

  return (
    <div
      data-safe-area-inset-root
      className="min-h-screen overflow-x-clip bg-[var(--bg)]"
      style={{ boxSizing: "border-box", paddingTop: "var(--safe-area-inset-top)" }}
    >
      {/* top bar */}
      <header
        data-safe-area-sticky-top
        className="sticky z-20 border-b border-[var(--navy-deep)] bg-[var(--navy)] text-white"
        style={{ top: "var(--safe-area-inset-top)" }}
      >
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 sm:px-6">
          <span className="mono text-[11px] font-bold uppercase tracking-[0.18em] text-teal-200">
            NetSuite Sandbox
          </span>
          <span className="text-sm text-white/80">Rafael Neves · projeto de estudo</span>
          <span className="ml-auto hidden items-center gap-1.5 text-xs text-white/70 sm:flex">
            <Building2 size={14} /> Subsidiary: Physiometrix BR · Location: Matriz RJ
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
        {/* hero */}
        <section className="pt-8 sm:pt-12">
          <h1 className="max-w-3xl text-[clamp(1.7rem,5vw,2.9rem)] font-bold leading-[1.12] tracking-tight text-[var(--navy-deep)]">
            Equipamentos médicos com número de série no Oracle NetSuite
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-[var(--muted)] sm:text-lg">
            Cenário pequeno e completo: a empresa vende equipamento rastreado por serial e precisa
            controlar cadastro, estoque, cliente, pedido, expedição e faturamento — do CSV Import
            ao Saved Search.
          </p>
        </section>

        {/* downloads */}
        <section aria-label="Downloads" className="mt-8 rounded-2xl bg-[var(--navy-deep)] p-5 text-white shadow-lg sm:p-7">
          <div className="flex flex-wrap items-start gap-4">
            <div className="min-w-0 flex-1 basis-64">
              <h2 className="text-xl font-bold">Arquivos do projeto</h2>
              <p className="mt-1 text-sm leading-relaxed text-white/75">
                Baixe os CSVs e importe no sandbox nessa ordem: Customers → Vendors → Items →
                saldo com série. O PDF resume o projeto em uma página.
              </p>
              {lastDownload && (
                <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-teal-100">
                  <CheckCircle2 size={14} /> {lastDownload} gerado — confira a pasta de downloads.
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={savePdf}
              className="flex items-center gap-3 rounded-xl bg-[var(--red)] px-5 py-4 text-left font-bold shadow-md transition hover:brightness-110 active:scale-[0.98]"
            >
              <FileText size={26} className="shrink-0" />
              <span>
                Baixar o PDF do projeto
                <span className="block text-xs font-normal text-white/85">
                  Projeto_NetSuite_Rafael_Neves.pdf · 1 página
                </span>
              </span>
            </button>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {CSV_FILES.map((file) => (
              <button
                key={file.id}
                type="button"
                onClick={() => saveCsv(file)}
                className="group flex items-center gap-3 rounded-xl bg-white px-4 py-3.5 text-left text-[var(--ink)] shadow-sm transition hover:bg-[var(--teal-soft)] active:scale-[0.98]"
              >
                <FileSpreadsheet size={24} className="shrink-0 text-[var(--teal)]" />
                <span className="min-w-0">
                  <span className="mono block truncate text-sm font-bold">{file.filename}</span>
                  <span className="block text-xs text-[var(--muted)]">
                    {file.rows.length} registros · {file.label}
                  </span>
                </span>
                <Download size={17} className="ml-auto shrink-0 text-[var(--muted)] group-hover:text-[var(--teal)]" />
              </button>
            ))}
          </div>
        </section>

        {/* flow */}
        <section aria-label="Fluxo principal" className="mt-12">
          <h2 className="text-2xl font-bold tracking-tight text-[var(--navy-deep)]">
            Fluxo: Sales Order → Item Fulfillment → Invoice
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-[var(--muted)]">
            Toque em cada etapa para ver o que acontece nela. Cobre vendas, estoque, faturamento e
            rastreabilidade num caminho só.
          </p>

          <div className="mt-5 flex flex-col gap-3 md:flex-row md:items-stretch">
            {FLOW.map((step, i) => {
              const Icon = step.icon;
              const active = step.id === activeStep.id;
              return (
                <div key={step.id} className="flex flex-col gap-3 md:flex-1 md:flex-row md:items-center">
                  <button
                    type="button"
                    onClick={() => setActiveStep(step)}
                    aria-pressed={active}
                    className={`w-full rounded-2xl border-2 p-5 text-left transition active:scale-[0.99] ${
                      active
                        ? "border-[var(--teal)] bg-[var(--surface)] shadow-md"
                        : "border-[var(--line)] bg-[var(--surface-2)] hover:border-[var(--teal)]"
                    }`}
                  >
                    <span className="mono text-xs font-bold tracking-widest text-[var(--teal)]">{step.step}</span>
                    <span className="mt-2 flex items-center gap-2 text-lg font-bold text-[var(--navy-deep)]">
                      <Icon size={20} className="shrink-0 text-[var(--navy)]" /> {step.title}
                    </span>
                    <span className="mono mt-2 inline-block rounded-full bg-[var(--teal-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--teal)]">
                      {step.status}
                    </span>
                  </button>
                  {i < FLOW.length - 1 && (
                    <ArrowRight size={20} className="mx-auto shrink-0 rotate-90 text-[var(--muted)] md:rotate-0" />
                  )}
                </div>
              );
            })}
          </div>

          <div className="mt-4 grid gap-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6 md:grid-cols-[1.4fr_1fr]">
            <div>
              <h3 className="font-bold text-[var(--navy-deep)]">{activeStep.title}</h3>
              <p className="mt-1.5 leading-relaxed text-[var(--muted)]">{activeStep.detail}</p>
            </div>
            <ul className="space-y-1.5 self-center">
              {activeStep.fields.map((f) => (
                <li key={f} className="mono rounded-lg bg-[var(--surface-2)] px-3 py-1.5 text-[13px] text-[var(--ink)]">
                  {f}
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-4 flex gap-3 rounded-2xl border border-amber-200 bg-[var(--amber-soft)] p-5">
            <GitBranch size={22} className="mt-0.5 shrink-0 text-[var(--amber)]" />
            <div>
              <h3 className="font-bold text-[var(--navy-deep)]">SuiteFlow — aprovação acima de R$ 10.000</h3>
              <p className="mt-1 text-sm leading-relaxed text-[var(--muted)]">
                Workflow no Sales Order: se <span className="mono text-[var(--ink)]">Amount &gt; 10000</span>,
                o pedido entra em <em>Pending Approval</em> e só segue para fulfillment depois que o
                gerente aprova. O monitor de R$ 18.500 e o ventilador de R$ 42.000 caem na regra; o
                cabo de ECG de R$ 450, não.
              </p>
            </div>
          </div>
        </section>

        {/* CSV preview */}
        <section aria-label="Prévia dos CSVs" className="mt-12">
          <h2 className="text-2xl font-bold tracking-tight text-[var(--navy-deep)]">Prévia dos dados mestres</h2>
          <p className="mt-1 max-w-2xl text-sm text-[var(--muted)]">
            Exatamente o conteúdo de cada arquivo baixado. O External ID é a chave que permite
            reimportar sem duplicar registro.
          </p>

          <div className="mt-5 flex flex-wrap gap-2" role="tablist" aria-label="Arquivos CSV">
            {CSV_FILES.map((file) => (
              <button
                key={file.id}
                type="button"
                role="tab"
                aria-selected={file.id === activeCsv.id}
                onClick={() => setActiveCsv(file)}
                className={`mono rounded-full px-4 py-2 text-sm font-semibold transition active:scale-[0.97] ${
                  file.id === activeCsv.id
                    ? "bg-[var(--navy)] text-white shadow"
                    : "border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--navy)] hover:text-[var(--navy)]"
                }`}
              >
                {file.filename}
              </button>
            ))}
          </div>

          <div className="mt-4 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)] shadow-sm">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-[var(--line)] bg-[var(--surface-2)] px-5 py-3.5">
              <div className="min-w-0">
                <p className="mono text-[13px] font-semibold text-[var(--navy)] [overflow-wrap:anywhere]">
                  {activeCsv.recordType}
                </p>
                <p className="text-sm text-[var(--muted)]">{activeCsv.note}</p>
              </div>
              <button
                type="button"
                onClick={() => saveCsv(activeCsv)}
                className="ml-auto flex shrink-0 items-center gap-2 rounded-lg bg-[var(--teal)] px-4 py-2.5 text-sm font-bold text-white transition hover:brightness-110 active:scale-[0.97]"
              >
                <Download size={16} /> Baixar {activeCsv.filename}
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--line)]">
                    {activeCsv.headers.map((h) => (
                      <th key={h} className="mono whitespace-nowrap px-4 py-3 text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {activeCsv.rows.map((row) => (
                    <tr key={row.join("|")} className="border-b border-[var(--line)] last:border-0 hover:bg-[var(--surface-2)]">
                      {row.map((cell, i) => (
                        <td
                          key={i}
                          className={`whitespace-nowrap px-4 py-3 ${
                            i === 0 ? "mono font-bold text-[var(--navy)]" : "text-[var(--ink)]"
                          } ${cell === "Yes" ? "font-bold text-[var(--teal)]" : ""}`}
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* saved searches */}
        <section aria-label="Saved Searches" className="mt-12">
          <h2 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-[var(--navy-deep)]">
            <Search size={24} className="text-[var(--teal)]" /> Saved Searches
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-[var(--muted)]">
            Três buscas que viram relatório e portlet de dashboard. Na entrevista:{" "}
            <em>“Saved Search eu monto igual SQL: critério, filtro e coluna de resultado.”</em>
          </p>
          <div className="mt-5 grid gap-4 md:grid-cols-3">
            {SEARCHES.map((s) => (
              <article key={s.title} className="flex flex-col rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-sm">
                <span className="mono text-[11px] font-bold uppercase tracking-widest text-[var(--teal)]">{s.type}</span>
                <h3 className="mt-1.5 text-lg font-bold text-[var(--navy-deep)]">{s.title}</h3>
                <dl className="mt-3 space-y-2.5 text-sm">
                  <div>
                    <dt className="font-semibold text-[var(--muted)]">Critérios</dt>
                    <dd className="mono mt-0.5 text-[13px] leading-relaxed">{s.criteria}</dd>
                  </div>
                  <div>
                    <dt className="font-semibold text-[var(--muted)]">Colunas</dt>
                    <dd className="mono mt-0.5 text-[13px] leading-relaxed">{s.columns}</dd>
                  </div>
                </dl>
                <p className="mt-3 border-t border-[var(--line)] pt-3 text-sm leading-relaxed text-[var(--muted)]">{s.use}</p>
              </article>
            ))}
          </div>
        </section>

        {/* suitescript */}
        <section aria-label="SuiteScript" className="mt-12 grid gap-4 lg:grid-cols-[1fr_1.5fr]">
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 shadow-sm">
            <ShieldCheck size={26} className="text-[var(--teal)]" />
            <h2 className="mt-3 text-2xl font-bold tracking-tight text-[var(--navy-deep)]">
              SuiteScript valida a série
            </h2>
            <p className="mt-2 leading-relaxed text-[var(--muted)]">
              User Event <span className="mono text-[var(--ink)]">beforeSubmit</span>: percorre as
              linhas do item e, se alguma estiver sem{" "}
              <span className="mono text-[var(--ink)]">custcol_serial_number</span>, lança{" "}
              <span className="mono text-[var(--ink)]">N/error</span> e impede salvar.
            </p>
            <p className="mt-3 flex items-start gap-2 text-sm leading-relaxed text-[var(--muted)]">
              <ScanBarcode size={17} className="mt-0.5 shrink-0 text-[var(--teal)]" />
              Sem serial não há rastreabilidade — a validação protege o processo na origem, não no
              relatório depois.
            </p>
          </div>
          <div className="overflow-hidden rounded-2xl bg-[var(--navy-deep)] shadow-md">
            <p className="mono border-b border-white/10 px-5 py-3 text-xs font-semibold text-teal-200">
              validate_serial_ue.js · SuiteScript 2.1 · UserEventScript
            </p>
            <pre className="mono overflow-x-auto p-5 text-[12.5px] leading-relaxed text-slate-100">{SUITESCRIPT}</pre>
          </div>
        </section>

        {/* learned */}
        <section aria-label="O que aprendi" className="mt-12 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 shadow-sm sm:p-8">
          <h2 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-[var(--navy-deep)]">
            <ClipboardList size={24} className="text-[var(--teal)]" /> O que aprendi — roteiro de 1 minuto
          </h2>
          <ol className="mt-5 space-y-4">
            {[
              ["Dados mestres primeiro.", "Importei customers, vendors e items via CSV Import com External ID; equipamento nasce com Use Serial Numbers = Yes."],
              ["O fluxo é uma cadeia.", "Sales Order reserva, Item Fulfillment baixa o estoque informando a série, Invoice fatura. Cada documento nasce do anterior."],
              ["Serial é a rastreabilidade.", "MON2026001 sai da Matriz RJ para o Hospital Santa Clara e continua consultável por Saved Search depois da venda."],
              ["Regra de negócio sem código e com código.", "SuiteFlow aprova pedido acima de R$ 10.000; SuiteScript barra salvar sem número de série."],
            ].map(([head, body], i) => (
              <li key={head} className="flex gap-4">
                <span className="mono flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--teal-soft)] text-sm font-bold text-[var(--teal)]">
                  {i + 1}
                </span>
                <p className="leading-relaxed text-[var(--muted)]">
                  <strong className="text-[var(--ink)]">{head}</strong> {body}
                </p>
              </li>
            ))}
          </ol>
        </section>
      </main>
    </div>
  );
}
