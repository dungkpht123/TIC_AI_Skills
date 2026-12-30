import { applyDecorators, Param, type PipeTransform, ValidationPipe } from '@nestjs/common';
import { Transform, type TransformFnParams, Type } from 'class-transformer';
import { IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Matches, Max, MaxLength, Min, type ValidationError } from 'class-validator';
import { ApiException, notFound } from './errors.ts';

const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const clean = ({ value }: TransformFnParams) => (typeof value === 'string' ? value.trim().normalize('NFC') : value);
/** Empty text becomes null; a missing value stays missing, so PATCH can tell the two apart. */
const emptyToNull = (params: TransformFnParams) => (params.value === undefined ? undefined : clean(params) || null);
const limit = (max: number) => MaxLength(max, { message: `Nội dung nhập dài tối đa ${max} ký tự.` });

export const Text = (label: string, max = 2000) =>
  applyDecorators(Transform(clean), IsString({ message: `Vui lòng nhập ${label}.` }), IsNotEmpty({ message: `Vui lòng nhập ${label}.` }), limit(max));
export const OptionalText = (max = 2000) => applyDecorators(Transform(emptyToNull), IsOptional(), IsString(), limit(max));
export const OneOf = (values: object, label: string) => IsIn(Object.values(values), { message: `Vui lòng chọn ${label}.` });
export const OptionalOneOf = (values: object) => applyDecorators(Transform(emptyToNull), IsOptional(), IsIn(Object.values(values)));
export const RefId = (label: string) => Matches(uuid, { message: `Vui lòng chọn ${label}.` });
export const OptionalRefId = () => applyDecorators(Transform(emptyToNull), IsOptional(), Matches(uuid));

export class PageQuery {
  @Type(() => Number) @IsInt() @Min(1) @Max(1_000_000) page: number = 1;
  @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize: number = 20;
}
export const slice = ({ page, pageSize }: PageQuery) => ({ skip: (page - 1) * pageSize, take: pageSize });

const uuidOr404: PipeTransform<string, string> = { transform: (value) => (uuid.test(value) ? value : notFound()) };
/** A path parameter that holds the id of a row. */
export const Id = () => Param('id', uuidOr404);

function firstError(errors: ValidationError[]): { field: string; message: string } {
  const error = errors[0]!;
  if (error.children?.length) return firstError(error.children);
  return { field: error.property, message: Object.values(error.constraints ?? {})[0] ?? '' };
}
export const validation = () =>
  new ValidationPipe({
    transform: true, whitelist: true, forbidNonWhitelisted: true, stopAtFirstError: true,
    exceptionFactory: (errors) => {
      const { field, message } = firstError(errors);
      // Messages written by class-validator are for developers and start with the field name.
      const isOurs = message.startsWith('Vui lòng') || message.startsWith('Nội dung');
      return new ApiException(400, 'INVALID_INPUT', isOurs ? message : `Trường "${field}" không hợp lệ.`, { field });
    },
  });
