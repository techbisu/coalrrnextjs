import React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AddContributionSchema } from '@/shared/schemas/nominee-pool.schema';
import { z } from 'zod';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/shared/components/ui/dialog';
import { Button } from '@/shared/components/ui/button';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/shared/components/ui/form';
import { Input } from '@/shared/components/ui/input';
import { toast } from 'sonner';

type FormValues = z.infer<typeof AddContributionSchema>;

interface FormADialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  poolId?: string;
  nomineeDefault?: { name: string; panHash: string };
  onSuccess: () => void;
}

export function FormADialog({ 
  open, 
  onOpenChange, 
  poolId, 
  nomineeDefault, 
  onSuccess 
}: FormADialogProps) {
  const form = useForm<FormValues>({
    resolver: zodResolver(AddContributionSchema),
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: {
      nominee_name: nomineeDefault?.name || '',
      nominee_pan_hash: nomineeDefault?.panHash || '',
      share_reg_id: '',
      share_acres: '',
      relationship: '',
      pool_id: poolId,
    }
  });

  const onSubmit = async (data: FormValues) => {
    try {
      const endpoint = poolId 
        ? `/api/nominee-pools/${poolId}/contribution` 
        : `/api/nominee-pools`;
        
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(data),
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.message || 'Failed to submit Form A');
      }

      toast.success('Form A contribution added successfully');
      form.reset();
      onSuccess();
      onOpenChange(false);
    } catch (error: any) {
      toast.error(error.message || 'An error occurred while adding contribution');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Add Form-A Contribution</DialogTitle>
          <DialogDescription>
            Record a new land share contribution for this nominee.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="nominee_name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Nominee Name</FormLabel>
                  <FormControl>
                    <Input placeholder="Enter nominee name" {...field} disabled={!!nomineeDefault?.name} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="nominee_pan_hash"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Nominee PAN</FormLabel>
                  <FormControl>
                    <Input placeholder="Enter PAN hash" {...field} disabled={!!nomineeDefault?.panHash} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="share_reg_id"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Share Register ID</FormLabel>
                  <FormControl>
                    <Input placeholder="Enter Share Register ID" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="share_acres"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Share (Acres)</FormLabel>
                  <FormControl>
                    <Input placeholder="0.0000" type="number" step="0.0001" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="relationship"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Relationship (Optional)</FormLabel>
                  <FormControl>
                    <Input placeholder="e.g. Son, Daughter" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="flex justify-end pt-4">
              <Button type="button" variant="outline" className="mr-2" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? 'Saving...' : 'Save Contribution'}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
