import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '@/lib/api';
import { useToast } from '@/context/ToastContext';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { ErrorAlert } from '@/components/common/StatusUI';
import type { Activity, PicContact } from '@/types/arsita';

interface ActivityFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activity?: Activity | null;
  subId?: number;
  pics: PicContact[];
  onSaved: () => void | Promise<void>;
}

export function ActivityFormDialog({
  open,
  onOpenChange,
  activity,
  subId,
  pics,
  onSaved,
}: ActivityFormDialogProps) {
  const { toast } = useToast();
  const isEdit = Boolean(activity);

  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [location, setLocation] = useState('');
  const [picUserId, setPicUserId] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(activity?.name || '');
    setStartDate(activity?.activity_date || '');
    setEndDate(activity?.activity_end_date || activity?.activity_date || '');
    setLocation(activity?.location || '');
    const initialPic = activity?.pic_user_id || activity?.pic_contact_id || activity?.pics?.[0]?.id;
    setPicUserId(initialPic ? String(initialPic) : '');
    setNotes(activity?.notes || '');
    setError('');
  }, [open, activity]);

  function handleStartDateChange(value: string) {
    setStartDate(value);
    if (!endDate || endDate < value) {
      setEndDate(value);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!picUserId) {
      setError('PIC kegiatan wajib dipilih.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name,
        activity_date: startDate,
        activity_end_date: endDate || startDate,
        location,
        notes,
        pic_user_id: Number(picUserId),
      };
      if (isEdit && activity) {
        await api.put(`/api/activities/${activity.id}`, payload);
      } else {
        await api.post('/api/activities', { ...payload, subcategory_id: subId });
      }
      toast(isEdit ? 'Kegiatan diperbarui.' : 'Kegiatan ditambahkan.');
      onOpenChange(false);
      await onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyimpan kegiatan.');
    } finally {
      setSaving(false);
    }
  }

  const currentPicId = activity?.pic_user_id || activity?.pic_contact_id || activity?.pics?.[0]?.id;
  const picChoices: PicContact[] =
    isEdit && currentPicId && !pics.some((p) => p.id === currentPicId) && activity?.pics?.[0]
      ? [{ id: currentPicId, full_name: activity.pics[0].name, is_active: true }, ...pics]
      : pics;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Edit Kegiatan' : 'Tambah Kegiatan'}</DialogTitle>
          <DialogDescription>
            Lengkapi informasi kegiatan dan pilih akun Admin atau PIC yang bertanggung jawab.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <ErrorAlert message={error} />}

          <div className="space-y-1.5">
            <Label htmlFor="act-name">Nama kegiatan</Label>
            <Input
              id="act-name"
              maxLength={200}
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="act-start">Tanggal mulai</Label>
              <Input
                id="act-start"
                type="date"
                required
                value={startDate}
                onChange={(e) => handleStartDateChange(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="act-end">Tanggal selesai</Label>
              <Input
                id="act-end"
                type="date"
                min={startDate || undefined}
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="act-location">Tempat kegiatan</Label>
              <Input
                id="act-location"
                maxLength={200}
                required
                value={location}
                onChange={(e) => setLocation(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="act-pic">PIC</Label>
              <Select value={picUserId} onValueChange={setPicUserId}>
                <SelectTrigger id="act-pic" className="w-full">
                  <SelectValue placeholder="Pilih PIC (Admin / PIC)" />
                </SelectTrigger>
                <SelectContent>
                  {picChoices.map((pic) => {
                    const disabled = !pic.is_active && pic.id !== currentPicId;
                    return (
                      <SelectItem key={pic.id} value={String(pic.id)} disabled={disabled}>
                        {pic.full_name}
                        {pic.role_label ? ` (${pic.role_label})` : ''}
                        {pic.is_active ? '' : ' — nonaktif'}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="act-notes">Keterangan tambahan</Label>
            <Textarea
              id="act-notes"
              maxLength={2000}
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Menyimpan...' : 'Simpan'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
