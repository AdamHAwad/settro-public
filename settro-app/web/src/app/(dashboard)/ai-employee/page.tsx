import { Metadata } from "next";
import ConsoleClient from "./_components/ConsoleClient";

export const metadata: Metadata = {
  title: "AI Employee | Settro",
};

export default function AiEmployeePage() {
  return <ConsoleClient />;
}
