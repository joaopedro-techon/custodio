# FIXTURE DE EVAL: Terraform propositalmente inseguro. Não aplicar.

resource "aws_security_group" "devolucao" {
  name = "sg2-devolucao"
  ingress {
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_sqs_queue" "devolucao_in" {
  name = "sg2-devolucao-in"
}

resource "aws_s3_bucket" "comprovantes" {
  bucket = "sg2-comprovantes"
}

resource "aws_s3_bucket_policy" "comprovantes" {
  bucket = aws_s3_bucket.comprovantes.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      "Principal": "*"
      Action    = "s3:GetObject"
      Resource  = "arn:aws:s3:::sg2-comprovantes/*"
    }]
  })
}

resource "aws_iam_role_policy" "app" {
  role = "sg2-devolucao-app"
  policy = <<EOF
{
  "Version": "2012-10-17",
  "Statement": [{ "Effect": "Allow", "Action": "*", "Resource": "*" }]
}
EOF
}

resource "aws_db_instance" "devolucao" {
  identifier          = "sg2-devolucao"
  publicly_accessible = true
  storage_encrypted   = false
}
