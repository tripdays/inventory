import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-signup',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './signup.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SignupComponent {
  private authService = inject(AuthService);
  // Fix: Explicitly type the injected FormBuilder to resolve a type inference issue.
  private fb: FormBuilder = inject(FormBuilder);

  showLogin = output();

  signupForm = this.fb.group({
    fullName: ['', Validators.required],
    username: ['', Validators.required],
    password: ['', [Validators.required, Validators.minLength(6)]],
    contact: ['', Validators.required],
    address: ['', Validators.required],
  });
  
  successMessage = signal<string | null>(null);

  onSubmit() {
    if (this.signupForm.invalid) {
      return;
    }

    const { fullName, username, password, contact, address } = this.signupForm.value;
    this.authService.signup({
      fullName: fullName!,
      username: username!,
      password: password!,
      contact: contact!,
      address: address!,
    });
    
    this.successMessage.set('Account created successfully! You can now log in.');
    this.signupForm.reset();
  }
}
