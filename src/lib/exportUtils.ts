import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import writeXlsxFile, { type Row } from 'write-excel-file/browser';
import type { PayrollRecord } from '../types/ems';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
  }).format(amount || 0);
}

export function getMonthLabel(month: number, year: number): string {
  const name = MONTH_NAMES[Math.max(0, Math.min(11, month - 1))] ?? String(month);
  return `${name} ${year}`;
}

export function downloadSalarySlipPdf(record: PayrollRecord): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const periodLabel = getMonthLabel(record.month, record.year);

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 595, 92, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text('MERIDIAN EMS', 44, 42);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(203, 213, 225);
  doc.text('Employee Compensation & Payroll Statement', 44, 62);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(`SALARY SLIP — ${periodLabel.toUpperCase()}`, 551, 50, { align: 'right' });

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text('Employee Information', 44, 126);

  doc.setDrawColor(226, 232, 240);
  doc.line(44, 134, 551, 134);

  doc.setFont('helvetica', 'normal');
  const leftDetails = [
    `Employee Name: ${record.employeeName ?? 'N/A'}`,
    `Employee ID: ${record.employeeCode ?? 'N/A'}`,
    `Email: ${record.email ?? 'N/A'}`,
  ];
  const rightDetails = [
    `Department: ${record.departmentName ?? 'Unassigned'}`,
    `Designation: ${record.designation ?? 'N/A'}`,
    `Payment Status: ${record.paymentStatus}`,
  ];

  leftDetails.forEach((line, idx) => doc.text(line, 44, 156 + idx * 18));
  rightDetails.forEach((line, idx) => doc.text(line, 320, 156 + idx * 18));

  autoTable(doc, {
    startY: 224,
    margin: { left: 44, right: 44 },
    head: [['Compensation Component', 'Category', 'Amount (USD)']],
    body: [
      ['Basic Salary', 'Earnings', formatCurrency(record.basicSalary)],
      ['Allowances (Housing, Transit, Medical)', 'Earnings', formatCurrency(record.allowances)],
      ['Performance Bonus', 'Earnings', formatCurrency(record.bonus)],
      ['Tax & Statutory Deductions', 'Deductions', `- ${formatCurrency(record.deductions)}`],
    ],
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    styles: {
      fontSize: 10,
      cellPadding: 10,
    },
    columnStyles: {
      2: { halign: 'right' },
    },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 380;

  doc.setFillColor(241, 245, 249);
  doc.rect(44, finalY + 18, 507, 46, 'F');
  doc.setDrawColor(203, 213, 225);
  doc.rect(44, finalY + 18, 507, 46, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('Net Payable Salary', 60, finalY + 46);
  doc.setTextColor(29, 78, 216);
  doc.setFontSize(14);
  doc.text(formatCurrency(record.netSalary), 535, finalY + 46, { align: 'right' });

  if (record.notes) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(`Notes: ${record.notes}`, 44, finalY + 90);
  }

  doc.setFontSize(8.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Generated on ${new Date().toLocaleDateString()} · Meridian EMS Payroll System`,
    44,
    785
  );

  const safeCode = (record.employeeCode ?? 'EMP').replace(/[^A-Za-z0-9_-]/g, '');
  doc.save(`SalarySlip_${safeCode}_${record.year}_${String(record.month).padStart(2, '0')}.pdf`);
}

export async function exportReportToExcel(
  title: string,
  columns: Array<{ header: string; key: string }>,
  rows: Array<Record<string, unknown>>
): Promise<void> {
  const headerRow: Row = columns.map((c) => ({
    value: c.header,
    fontWeight: 'bold',
  }));

  const bodyRows: Row[] = rows.map((row) =>
    columns.map((c) => {
      const raw = row[c.key];
      if (typeof raw === 'number' && Number.isFinite(raw)) {
        return { type: Number, value: raw };
      }
      return {
        type: String,
        value: raw === null || raw === undefined ? '' : String(raw),
      };
    })
  );

  const safeName = title.replace(/[^A-Za-z0-9_-]/g, '_');
  await writeXlsxFile([headerRow, ...bodyRows], {
    sheet: title.slice(0, 31),
  }).toFile(`${safeName}_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportReportToPdf(
  title: string,
  columns: Array<{ header: string; key: string }>,
  rows: Array<Record<string, unknown>>
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text(`Meridian EMS — ${title}`, 40, 42);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Generated ${new Date().toLocaleString()} · ${rows.length} record(s)`,
    40,
    60
  );

  autoTable(doc, {
    startY: 78,
    margin: { left: 40, right: 40 },
    head: [columns.map((c) => c.header)],
    body: rows.map((row) =>
      columns.map((c) => {
        const val = row[c.key];
        return val === null || val === undefined ? '-' : String(val);
      })
    ),
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    styles: {
      fontSize: 8.5,
      cellPadding: 7,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
  });

  const safeName = title.replace(/[^A-Za-z0-9_-]/g, '_');
  doc.save(`${safeName}_${new Date().toISOString().slice(0, 10)}.pdf`);
}
