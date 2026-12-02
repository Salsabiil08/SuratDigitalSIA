import { PreparedLetterEditor } from "@/components/letters/prepared-letter-editor";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ disposisi?: string;jenis?: string }>;
}) {
  const {disposisi,jenis}=await searchParams;
  return <PreparedLetterEditor dispositionId={disposisi} initialType={!disposisi&&jenis==="eksternal"?"KRE":"IN"}/>;
}
