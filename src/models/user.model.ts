export interface User {
  id: number;
  fullName: string;
  username: string;
  password?: string; // Keep password optional to avoid exposing it in client-side data
  contact: string;
  address: string;
  role: string;
  joiningDate: string;
  employeeNo: string;
}