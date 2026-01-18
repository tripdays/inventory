import { Injectable } from '@angular/core';

declare var XLSX: any;

@Injectable({
  providedIn: 'root',
})
export class ExportService {

  private convertToCSV(data: any[], headers: string[]): string {
    const headerRow = headers.join(',');
    const rows = data.map(row => 
      headers.map(headerKey => {
        // Handle potential commas and quotes in data by wrapping in double quotes
        const value = String(row[headerKey] ?? '').replace(/"/g, '""');
        return `"${value}"`;
      }).join(',')
    );
    return [headerRow, ...rows].join('\n');
  }

  private downloadCSV(csvContent: string, filename: string): void {
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', filename);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  exportToCSV(data: any[], filename: string, headers?: string[]): void {
    if (data.length === 0) {
      alert('No data to export.');
      return;
    }
    const dataHeaders = headers ?? Object.keys(data[0]);
    this.exportToCSV_private(data, filename, dataHeaders);
  }

  private exportToCSV_private(data: any[], filename: string, headers: string[]): void {
    const csvContent = this.convertToCSV(data, headers);
    this.downloadCSV(csvContent, `${filename}.csv`);
  }
  
  exportAsExcelFile(data: any[], filename: string): void {
    const worksheet: any = XLSX.utils.json_to_sheet(data);
    const workbook: any = { Sheets: { 'data': worksheet }, SheetNames: ['data'] };
    const excelBuffer: any = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
    this.saveAsExcelFile(excelBuffer, filename);
  }

  exportMultipleSheetsAsExcelFile(sheets: { sheetName: string, data: any[] }[], filename: string): void {
    const workbook: any = { Sheets: {}, SheetNames: [] };
    for (const sheet of sheets) {
        const worksheet: any = XLSX.utils.json_to_sheet(sheet.data);
        workbook.Sheets[sheet.sheetName] = worksheet;
        workbook.SheetNames.push(sheet.sheetName);
    }
    const excelBuffer: any = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
    this.saveAsExcelFile(excelBuffer, filename);
  }

  private saveAsExcelFile(buffer: any, fileName: string): void {
      const data: Blob = new Blob([buffer], {type: 'application/octet-stream'});
      const a: HTMLAnchorElement = document.createElement('a');
      document.body.appendChild(a);
      a.style.display = 'none';
      const url: string = window.URL.createObjectURL(data);
      a.href = url;
      a.download = `${fileName}.xlsx`;
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
  }
}