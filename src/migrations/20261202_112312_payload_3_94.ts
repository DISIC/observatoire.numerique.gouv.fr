import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres';

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
	await db.execute(sql`
   ALTER TABLE "payload"."home_redirections_texts_with_images" DROP CONSTRAINT "home_redirections_texts_with_images_image_id_payload_media_id_fk";
  
  ALTER TABLE "payload"."help_additionnal_indicators_list" DROP CONSTRAINT "help_additionnal_indicators_list_indicator_id_payload_indicators_id_fk";
  
  ALTER TABLE "payload"."home_redirections_texts_with_images" ADD CONSTRAINT "home_redirections_texts_with_images_image_id_payloa_fd140c73_fk" FOREIGN KEY ("image_id") REFERENCES "payload"."payload_media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload"."help_additionnal_indicators_list" ADD CONSTRAINT "help_additionnal_indicators_list_indicator_id_paylo_34762d2a_fk" FOREIGN KEY ("indicator_id") REFERENCES "payload"."payload_indicators"("id") ON DELETE set null ON UPDATE no action;`);
}

export async function down({
	db,
	payload,
	req
}: MigrateDownArgs): Promise<void> {
	await db.execute(sql`
   ALTER TABLE "payload"."home_redirections_texts_with_images" DROP CONSTRAINT "home_redirections_texts_with_images_image_id_payloa_fd140c73_fk";
  
  ALTER TABLE "payload"."help_additionnal_indicators_list" DROP CONSTRAINT "help_additionnal_indicators_list_indicator_id_paylo_34762d2a_fk";
  
  ALTER TABLE "payload"."home_redirections_texts_with_images" ADD CONSTRAINT "home_redirections_texts_with_images_image_id_payload_media_id_fk" FOREIGN KEY ("image_id") REFERENCES "payload"."payload_media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload"."help_additionnal_indicators_list" ADD CONSTRAINT "help_additionnal_indicators_list_indicator_id_payload_indicators_id_fk" FOREIGN KEY ("indicator_id") REFERENCES "payload"."payload_indicators"("id") ON DELETE set null ON UPDATE no action;`);
}
