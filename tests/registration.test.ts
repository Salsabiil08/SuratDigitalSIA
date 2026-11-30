import {describe,it,expect} from 'vitest';
import {registrationInput,registrationError} from '../src/domain/registration';
function valid(){const f=new FormData();Object.entries({fullName:'Pegawai Baru',email:'NEW@EXAMPLE.COM',password:'Testing123!',confirmPassword:'Testing123!',unitId:'unit',positionId:'staff'}).forEach(([k,v])=>f.set(k,v));return f;}
describe('Pendaftaran pengguna',()=>{
 it('normalizes email and accepts an additional employee',()=>{expect(registrationInput(valid()).email).toBe('new@example.com');});
 it('rejects password mismatch',()=>{const f=valid();f.set('confirmPassword','different');expect(()=>registrationInput(f)).toThrow();});
 it('rejects missing unit',()=>{const f=valid();f.set('unitId','');expect(()=>registrationInput(f)).toThrow();});
 it('rejects short password',()=>{const f=valid();f.set('password','123');expect(()=>registrationInput(f)).toThrow();});
});

it('rejects a reserved test domain before signup',()=>{
 const f=valid();f.set('email','new@siadocs.test');
 expect(()=>registrationInput(f)).toThrow(/Domain uji/);
});
it('identifies Auth email failures separately from profile storage failures',()=>{
 expect(registrationError({code:'email_address_invalid'})).toMatch(/Alamat email ditolak/);
 expect(registrationError({code:'email_address_not_authorized'})).toMatch(/belum mengizinkan/);
 expect(registrationError({code:'unexpected_failure'})).toMatch(/belum berhasil disimpan/);
});
