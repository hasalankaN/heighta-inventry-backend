import { ApiProperty } from '@nestjs/swagger';

export class ApiResponseDto<T> {
  @ApiProperty({ example: 'success' })
  status: string;

  @ApiProperty({ example: 'Operation completed successfully' })
  message: string;

  @ApiProperty()
  data: T | null;
}

export class ErrorResponseDto extends ApiResponseDto<null> {
  @ApiProperty({ example: 'failed' })
  declare status: 'failed';

  @ApiProperty({ example: 'An error occurred' })
  declare message: string;

  @ApiProperty({ example: null })
  declare data: null;
}
