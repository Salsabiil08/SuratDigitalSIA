import { Card } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { peopleOptions } from '@/server/letter-workflow';
import { organizationMember } from '@/domain/official-sender';

export async function RecipientSenderSection() {
  const {people}=await peopleOptions();
  const members=people.filter(person=>organizationMember(person.id,person.position,person.unitId));
  return <Card className="space-y-3 p-4">
    <p className="text-sm text-neutral-600">
      Referensi pegawai dengan penugasan aktif untuk surat internal, termasuk Ambil Nomor. Pilihan pengirim resmi mengikuti penerima dan kewenangan akun pembuat.
    </p>
    <Table>
      <TableHeader><TableRow>{['Nama','Jabatan','Unit Kerja'].map(label=><TableHead key={label} scope="col">{label}</TableHead>)}</TableRow></TableHeader>
      <TableBody>{members.map(person=><TableRow key={person.id}>
        <TableCell>{person.name}</TableCell><TableCell>{person.title}</TableCell><TableCell>{person.unitName}</TableCell>
      </TableRow>)}</TableBody>
    </Table>
    {!members.length&&<p className="text-sm">Belum ada pegawai dengan penugasan aktif.</p>}
  </Card>;
}
