import { ChangeDetectionStrategy, Component, inject, signal, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './login.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginComponent {
  private authService = inject(AuthService);
  // Fix: Explicitly type the injected FormBuilder to resolve a type inference issue.
  private fb: FormBuilder = inject(FormBuilder);

  showSignup = output();

  loginForm = this.fb.group({
    username: ['admin', Validators.required],
    password: ['password', Validators.required],
  });

  errorMessage = signal<string | null>(null);

  onSubmit() {
    if (this.loginForm.invalid) {
      return;
    }

    const { username, password } = this.loginForm.value;
    const success = this.authService.login(username!, password!);

    if (!success) {
      this.errorMessage.set('Invalid username or password.');
    } else {
      this.errorMessage.set(null);
    }
  }
}
